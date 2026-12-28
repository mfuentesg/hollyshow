import { Button, Field, Modal, TextArea } from "@hollyshow/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/** Pastes a whole lyric to be cut into sections. */
export function SplitDialog({
  onApply,
  onClose,
}: {
  onApply: (text: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  return (
    <Modal
      title={t("songs.splitText")}
      closeLabel={t("common.close")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" disabled={!text.trim()} onClick={() => onApply(text)}>
            {t("songs.splitApply")}
          </Button>
        </>
      }
    >
      <Field label={t("songs.splitLabel")} hint={t("songs.splitHint")}>
        {(id, d) => (
          <TextArea
            id={id}
            aria-describedby={d}
            rows={12}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
    </Modal>
  );
}
