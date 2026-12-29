// Google's People API, as much of it as Qamille uses: contacts, other contacts, sync tokens, etags.
import crypto from 'node:crypto';

const GROUPS = ['names', 'emailAddresses', 'phoneNumbers', 'addresses', 'organizations', 'birthdays', 'biographies'];
const fail = (status, code, message) => { throw Object.assign(new Error(message), { status, body: { error: { code: status, status: code, message } } }); };
/** The refusals a test can ask for, by name (`People.fail`). */
export const REFUSALS = {
  denied: [403, 'PERMISSION_DENIED', 'The caller does not have permission'],
  tooMany: [429, 'RESOURCE_EXHAUSTED', "Quota exceeded for quota metric 'Critical read requests (Contact and Profile Reads)'"],
  unavailable: [503, 'UNAVAILABLE', 'The service is currently unavailable.'],
};

export class People {
  constructor() {
    this.contacts = new Map(); // email -> Map(resourceName, person)
    this.others = new Map();
    this.version = 1;
    this.expiredTokens = false;
    this.failures = [];
    this.pageSize = 1000;
  }
  /** The next `times` requests with this method are refused with `error`, a name of REFUSALS. */
  fail({ method, times = 1, error }) { this.failures.push({ method, times, refusal: REFUSALS[error] }); }
  of(email) {
    if (!this.contacts.has(email)) { this.contacts.set(email, new Map()); this.others.set(email, new Map()); }
    return this.contacts.get(email);
  }
  save(email, person) {
    const id = person.resourceName ?? `people/c${crypto.randomInt(1e12)}`;
    const etag = `e${++this.version}`;
    const tail = id.split('/')[1];
    // The source is the contact too, with the number of its name in hexadecimal: Google's answers are like this.
    const source = { type: 'CONTACT', id: BigInt(tail.slice(1)).toString(16) };
    const saved = {
      ...person, resourceName: id, etag: `%${etag}`, version: this.version,
      metadata: { sources: [{ ...source, etag, updateTime: new Date().toISOString() }], objectType: 'PERSON' },
    };
    for (const group of GROUPS) if (saved[group]) saved[group] = saved[group].map((item, i) => ({ ...item, metadata: { ...(i ? {} : { primary: true }), source } }));
    if (saved.names?.[0]) {
      const [name] = saved.names;
      saved.names = [{ ...name, displayName: [name.givenName, name.middleName, name.familyName].filter(Boolean).join(' ') }];
    }
    for (const group of GROUPS) if (saved[group] && !saved[group].length) delete saved[group];
    this.of(email).set(id, saved);
    return saved;
  }
  addOther(email, { name, address }) {
    this.of(email);
    const id = `otherContacts/o${crypto.randomInt(1e12)}`;
    this.others.get(email).set(id, { resourceName: id, etag: `%o${++this.version}`, version: this.version, names: name ? [{ displayName: name, givenName: name }] : undefined, emailAddresses: [{ value: address }], metadata: { sources: [{ type: 'OTHER_CONTACT', id: id.split('/')[1] }] } });
  }
  named(email, name) {
    return [...this.of(email).values()].filter((p) => !p.metadata.deleted && p.names?.[0]?.displayName === name);
  }

  handle({ method, path, query, body, email }) {
    const failure = this.failures.find((one) => one.times > 0 && one.method === method);
    if (failure) { failure.times--; fail(...failure.refusal); }
    const mine = this.of(email);
    if (path === '/people/me/connections' && method === 'GET') return this.list(mine, 'connections', 'personFields', query);
    if (path === '/otherContacts' && method === 'GET') return this.list(this.others.get(email), 'otherContacts', 'readMask', query);
    if (path === '/people:createContact' && method === 'POST') {
      this.check(body);
      return shown(this.save(email, structuredClone(body)));
    }
    const [, id, action] = path.match(/^\/((?:people|otherContacts)\/[\w.-]+)(?::(\w+))?$/) ?? [];
    if (!id) return undefined;
    if (action === 'copyOtherContactToMyContactsGroup' && method === 'POST') {
      const other = this.others.get(email).get(id) ?? fail(404, 'NOT_FOUND', 'Requested entity was not found.');
      this.others.get(email).delete(id);
      return shown(this.save(email, { names: other.names?.map(({ givenName }) => ({ givenName })), emailAddresses: other.emailAddresses }));
    }
    const person = mine.get(id);
    if (!person || person.metadata.deleted) fail(404, 'NOT_FOUND', 'Requested entity was not found.');
    if (!action && method === 'GET') return shown(person);
    if (action === 'deleteContact' && method === 'DELETE') {
      mine.set(id, { resourceName: id, etag: person.etag, version: ++this.version, metadata: { ...person.metadata, deleted: true } });
      return {};
    }
    if (action === 'updateContact' && method === 'PATCH') {
      const source = body.metadata?.sources?.find((s) => s.type === 'CONTACT') ?? fail(400, 'INVALID_ARGUMENT', 'Request must have a contact source.');
      if (!body.etag && !(source.etag && source.id === person.metadata.sources[0].id)) fail(400, 'INVALID_ARGUMENT', 'Request must set person.etag or person.metadata.sources.etag for the source that is being updated.');
      if (source.etag !== person.metadata.sources[0].etag) fail(400, 'FAILED_PRECONDITION', 'Request person.etag is different than the current person.etag. Clear local cache and get the latest person.');
      this.check(body);
      const fields = (query.get('updatePersonFields') ?? '').split(',').filter(Boolean);
      if (!fields.length) fail(400, 'INVALID_ARGUMENT', 'updatePersonFields mask is required.');
      const next = structuredClone(person);
      for (const field of fields) next[field] = structuredClone(body[field] ?? []);
      return shown(this.save(email, next));
    }
    return undefined;
  }
  check(body) {
    for (const single of ['names', 'birthdays', 'biographies']) if ((body[single]?.length ?? 0) > 1) fail(400, 'INVALID_ARGUMENT', `Invalid ${single}: at most one is allowed.`);
    for (const address of body.emailAddresses ?? []) if (!address.value) fail(400, 'INVALID_ARGUMENT', 'Invalid email address.');
    const born = body.birthdays?.[0]?.date;
    if (born?.day && new Date(Date.UTC(born.year || 2000, born.month - 1, born.day)).getUTCDate() !== born.day) fail(400, 'INVALID_ARGUMENT', 'Invalid birthday.');
  }
  list(people, key, mask, query) {
    if (!query.get(mask)) fail(400, 'INVALID_ARGUMENT', `${mask} mask is required.`);
    const token = query.get('syncToken');
    if (token && (this.expiredTokens || !/^p\d+$/.test(token))) {
      throw Object.assign(new Error('expired'), { status: 400, body: { error: { code: 400, status: 'FAILED_PRECONDITION', message: 'Sync token is expired. Clear local cache and retry call without the sync token.', details: [{ reason: 'EXPIRED_SYNC_TOKEN' }] } } });
    }
    const all = [...people.values()].filter((p) => (token ? p.version > Number(token.slice(1)) : !p.metadata.deleted));
    const start = Number(query.get('pageToken') ?? 0);
    const size = Math.min(Number(query.get('pageSize') ?? 100), this.pageSize);
    const more = start + size < all.length;
    return { [key]: all.slice(start, start + size).map(shown), ...(more ? { nextPageToken: String(start + size) } : { nextSyncToken: `p${this.version}` }), totalItems: all.length };
  }
}
const shown = ({ version: _version, ...person }) => structuredClone(person);
