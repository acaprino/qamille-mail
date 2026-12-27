// The one question before a send, with every warning together: what the message seems to lack, each with the button that
// fixes it, and what its provider may refuse. The focus starts on the first correction, or on the way back when there is
// none, so an Enter right away sends nothing. Esc and the close button go back to the draft.
import { useRef } from 'react';
import Button from '../ui/Button';
import { Column } from '../ui/Layout';
import Modal, { ModalFooter } from '../ui/Modal';
import Note from '../ui/Note';
import { tr } from '../lib/i18n';
import { questionTitle, warningText, type SendWarning } from '../lib/send-review';

export type SendReviewDialogProps = {
  warnings: SendWarning[];
  attach: () => void;
  addSubject: () => void;
  back: () => void;
  send: () => void;
};

export default function SendReviewDialog({ warnings, attach, addSubject, back, send }: SendReviewDialogProps) {
  const correction = useRef<HTMLButtonElement>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const first = warnings.findIndex(({ kind }) => kind === 'missing_attachment' || kind === 'missing_subject');
  return (
    <Modal aria-labelledby="send-review-title" onClose={back} initialFocus={() => correction.current ?? stay.current}>
      <h2 id="send-review-title">{questionTitle(warnings)}</h2>
      <Column gap="sm">
        {warnings.map((warning, index) => (
          <Note
            key={index}
            tone="warning"
            title={warningText(warning)}
            actions={warning.kind === 'missing_attachment' || warning.kind === 'missing_subject' ? (
              <Button
                ref={index === first ? correction : undefined}
                variant="secondary"
                onClick={warning.kind === 'missing_attachment' ? attach : addSubject}
              >
                {warning.kind === 'missing_attachment' ? tr('Allega file', 'Attach files') : tr('Aggiungi oggetto', 'Add subject')}
              </Button>
            ) : undefined}
          />
        ))}
      </Column>
      <ModalFooter>
        <Button variant="secondary" onClick={send}>{tr('Invia comunque', 'Send anyway')}</Button>
        <Button ref={stay} variant="primary" onClick={back}>{tr('Torna alla bozza', 'Back to draft')}</Button>
      </ModalFooter>
    </Modal>
  );
}
