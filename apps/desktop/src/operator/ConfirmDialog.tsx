import { Button, Modal } from "@hollyshow/ui";
import { useTranslation } from "react-i18next";

/** Asks before something that cannot be undone. The focus starts on "Cancel". */
export function ConfirmDialog({
  title,
  detail,
  confirm,
  onConfirm,
  onClose,
}: {
  title: string;
  detail: string;
  confirm: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      title={title}
      width={440}
      align="center"
      closeLabel={t("common.close")}
      onClose={onClose}
      footer={
        <>
          <Button data-autofocus onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <p className="confirm__text">{detail}</p>
    </Modal>
  );
}
