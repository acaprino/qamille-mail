import tls from 'node:tls';

// Gmail's SMTP (smtp.gmail.com:465): signs in, takes a message, keeps it in Sent and delivers it.
// With `secure`, a certificate, the conversation begins in clear and goes on after STARTTLS (587).
export function serveSmtp(socket, google, secure, greet = true) {
  const send = (line) => socket.writable && socket.write(`${line}\r\n`);
  let buffer = '';
  let user = null;
  let from = null;
  let to = [];
  let data = null;
  let waiting = null;
  socket.setEncoding('latin1');
  socket.on('error', () => {});
  if (greet) send('220 smtp.gmail.com ESMTP fake - gsmtp');

  function signIn(email, ok) {
    if (!ok) return send('535-5.7.8 Username and Password not accepted.\r\n535 5.7.8  https://support.google.com/mail/?p=BadCredentials - gsmtp');
    user = email;
    send('235 2.7.0 Accepted');
  }
  function auth(mechanism, answer) {
    if (answer === undefined) { waiting = (line) => auth(mechanism, line); return send('334 '); }
    const text = Buffer.from(answer, 'base64').toString();
    if (mechanism === 'XOAUTH2') {
      const [, email, token] = text.match(/^user=([^\x01]*)\x01auth=Bearer ([^\x01]*)\x01\x01$/) ?? [];
      if (google.oauth.allows(token, 'https://mail.google.com/', email)) return signIn(email, true);
      waiting = () => signIn('', false);
      return send(`334 ${Buffer.from('{"status":"400","schemes":"Bearer","scope":"https://mail.google.com/"}').toString('base64')}`);
    }
    if (mechanism === 'PLAIN') { const [, email, password] = text.split('\0'); return signIn(email, google.passwordOf(email) === password); }
    return send('504 5.5.4 Unrecognized authentication type');
  }
  function run(line) {
    const [verb, ...rest] = line.split(' ');
    const argument = line.match(/<([^>]*)>/)?.[1] ?? '';
    switch (verb.toUpperCase()) {
      case 'EHLO': return send(`250-smtp.gmail.com at your service\r\n250-SIZE 35882577\r\n250-8BITMIME\r\n250-${secure ? 'STARTTLS' : 'AUTH LOGIN PLAIN XOAUTH2 PLAIN-CLIENTTOKEN OAUTHBEARER XOAUTH'}\r\n250-ENHANCEDSTATUSCODES\r\n250 SMTPUTF8`);
      case 'STARTTLS':
        if (!secure) return send('503 5.5.1 Already secure');
        send('220 2.0.0 Ready to start TLS');
        socket.removeAllListeners('data');
        return serveSmtp(new tls.TLSSocket(socket, { ...secure, isServer: true }), google, null, false);
      case 'AUTH': return auth(rest[0].toUpperCase(), rest[1]);
      case 'NOOP': return send('250 2.0.0 OK');
      case 'RSET': from = null; to = []; return send('250 2.1.5 Flushed');
      case 'QUIT': send('221 2.0.0 closing connection'); return socket.end();
      case 'MAIL':
        if (!user) return send('530-5.7.0 Authentication Required.');
        from = argument;
        return send('250 2.1.0 OK');
      case 'RCPT':
        if (!from) return send('503 5.5.1 MAIL first');
        if (google.refusedRecipients.has(argument)) return send('550-5.1.1 The email account that you tried to reach does not exist.\r\n550 5.1.1 NoSuchUser');
        to.push(argument);
        return send('250 2.1.5 OK');
      case 'DATA':
        if (!to.length) return send('503 5.5.1 RCPT first');
        data = '';
        return send('354 Go ahead');
      default:
        google.problems.push(`SMTP: ${line.slice(0, 100)}`);
        return send('502 5.5.1 Unrecognized command');
    }
  }
  function deliver(text) {
    const raw = Buffer.from(text.replace(/^\.\./gm, '.'), 'latin1');
    const sent = google.deliver(user, raw, to);
    google.outbox.push({ user, from, to: [...to], message: sent, via: 'smtp' });
    from = null;
    to = [];
    send('250 2.0.0 OK  1766300000 fake - gsmtp');
  }
  socket.on('data', (chunk) => {
    buffer += chunk;
    for (;;) {
      if (data !== null) {
        // The end is a line with only a dot; the message may be empty.
        const whole = `\r\n${buffer}`;
        const end = whole.indexOf('\r\n.\r\n');
        if (end < 0) return;
        const text = whole.slice(2, end + 2);
        buffer = whole.slice(end + 5);
        data = null;
        deliver(text);
        continue;
      }
      const end = buffer.indexOf('\r\n');
      if (end < 0) return;
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (waiting) { const answer = waiting; waiting = null; answer(line); } else run(line);
    }
  });
}
