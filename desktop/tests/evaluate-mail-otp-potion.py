"""Evaluate Potion Base 8M on the synthetic Qamille mail fixture.

Run with Python, numpy, safetensors and tokenizers. Pass the directory containing
model.safetensors and vocab.txt from counterparts-model-potion@0.1.0, a data-only
repackaging of the MinishLab weights. This evaluates classification only.

    python desktop/tests/evaluate-mail-otp-potion.py path/to/model
"""
import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

import numpy as np
from safetensors.numpy import load_file
from tokenizers import BertWordPieceTokenizer

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("model_directory", type=Path)
model = parser.parse_args().model_directory
digests = {
    "model.safetensors": "f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2",
    "vocab.txt": "1394523a67ddd404a825428018c0582a6998bcfa044ecbcbf1f4d71adb94c61c",
}
for filename, expected in digests.items():
    with (model / filename).open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != expected:
            parser.error(f"{filename} does not match the tested weights")

tokenizer = BertWordPieceTokenizer(str(model / "vocab.txt"))
table = load_file(model / "model.safetensors")["embeddings"]
unknown = tokenizer.token_to_id("[UNK]")

# These prototypes are separate from the mailbox examples used for evaluation.
positive = [
    "Complete your two-factor authentication challenge using the digits supplied in this email.",
    "A number was generated to let you unlock your user account. It is valid for one use.",
    "Proof of ownership for your web identity. Enter the short secret shown here.",
    "Provide the following sequence to acknowledge the login from your laptop.",
    "We have issued a password replacement token. Submit it in the recovery form.",
    "Use this temporary PIN to approve a transaction from your phone.",
    "The string below expires shortly. Type it in our secure verification dialog.",
    "We need to verify your identity before granting access to the site.",
    "Confirm ownership of your mailbox. Paste the temporary credential into the page.",
    "A six-digit authentication value is required to complete registration.",
    "Supply the mixed letters and digits to confirm a new device.",
    "A security code was generated for this login. Keep it private.",
    "Convalida il tuo profilo con il numero provvisorio contenuto nella mail.",
    "Per entrare nel portale digita le lettere e le cifre che ti abbiamo mandato.",
    "Conferma la richiesta dal tuo dispositivo usando la sequenza qui sotto.",
    "Autorizza il pagamento inserendo il PIN temporaneo nella schermata della banca.",
    "Abbiamo generato una credenziale monouso. Incollala nella schermata di autenticazione.",
    "Completa l'attivazione dell'account con il codice che trovi in questo messaggio.",
    "Scrivi le cifre nella pagina di recupero per cambiare la password.",
    "Il valore di convalida scade fra pochi minuti. Non condividerlo.",
    "Verifica che la casella di posta sia tua. Inserisci il valore nella finestra aperta.",
    "La seconda fase dell'accesso richiede questa sequenza segreta.",
    "Approvazione del nuovo dispositivo con un token di breve durata.",
    "Questo codice d'accesso è valido soltanto per la sessione corrente.",
]
negative = [
    "Your dispatch number helps you track the package on the carrier's website.",
    "Purchase reference for this receipt. Save the document for your records.",
    "Redeem our exclusive coupon at checkout for free shipping.",
    "Read our security awareness lesson about examples of common fraud attempts.",
    "Our team detected a new browser session and blocked it. Review your account history.",
    "Click the sign-in link in this email to access your profile without a password.",
    "No PIN is attached. Request a fresh credential if the previous one expired.",
    "Your case number for the identity review remains active; we'll get back to you.",
    "The verification process is complete. There is nothing more to enter.",
    "The following codes are permanent emergency backups. Store them offline.",
    "The login number in the quoted mail has expired. Ask the sender to resend it.",
    "Your refund was issued. The ID in this note identifies the transaction.",
    "Il numero qui sotto è il riferimento della spedizione con consegna a domicilio.",
    "Il nostro buono monouso vale per uno sconto sul prossimo acquisto.",
    "Per accedere apri il collegamento, senza inserire una password.",
    "Il riferimento della pratica di rimborso è indicato nell'allegato.",
    "Qualcuno ha effettuato l’accesso. Consulta l'attività recente dall'app.",
    "Il codice di ieri è scaduto. Questa mail è un avviso automatico.",
    "Il numero seguente identifica la fattura mensile. Non inserirlo per accedere.",
    "La procedura per confermare il profilo risulta conclusa.",
    "Scarica e conserva i codici di riserva dell'account.",
    "Ecco qualche esempio di codice di accesso per il corso di formazione.",
    "Qui trovi le ultime cifre della carta che hai scelto come metodo di pagamento.",
    "Il nuovo PIN della segreteria resta valido fino alla prossima modifica.",
]

def ids_for(text):
    encoded = tokenizer.encode(text, add_special_tokens=False).ids[:512]
    return [idx for idx in encoded if idx != unknown]

def embed(text):
    ids = ids_for(text)
    return table[ids].mean(axis=0) if ids else np.zeros(table.shape[1], dtype=np.float32)

# Fit one regularized linear model per language. The prototypes above and fixed
# regularization are used for fitting, without using any of the test messages.
classifiers = {}
for lang, start in (("en", 0), ("it", 12)):
    training = [*positive[start:start + 12], *negative[start:start + 12]]
    x = np.stack([embed(text) for text in training])
    center = x.mean(axis=0)
    x = x - center
    y = np.array([1.0] * 12 + [-1.0] * 12)
    similarity = x @ x.T
    scale = np.trace(similarity) / len(training)
    direction = x.T @ np.linalg.solve(similarity + scale * np.eye(len(training)), y)
    classifiers[lang] = table @ direction, -center @ direction

def score(text, lang):
    weights, intercept = classifiers[lang]
    ids = ids_for(text)
    return weights[ids].mean().item() + intercept if ids else -1.0

fixture = Path(__file__).resolve().parents[2] / "app/tests/messages/mail-otp.jsonl"
cases = [json.loads(line) for line in fixture.read_text(encoding="utf-8").splitlines()]
counts = Counter()
for case in cases:
    content = f"{case['subject']}\n{case['body']}"
    content = re.sub(r"https?://\S+", " link ", content)
    content = re.sub(r"\b\w*[0-9]\w*(?:-\w+)*\b", " ", content)
    predicted = score(content, case["language"]) > 0
    expected = case["expected"] is not None
    outcome = ("tp" if predicted else "fn") if expected else ("fp" if predicted else "tn")
    counts[case["language"], outcome] += 1

for lang in ("en", "it"):
    print(lang, ", ".join(f"{key}={counts[lang, key]}" for key in ("tp", "tn", "fp", "fn")))
print(f"{sum(counts[lang, key] for lang in ('en', 'it') for key in ('tp', 'tn'))}/{len(cases)} correct")
