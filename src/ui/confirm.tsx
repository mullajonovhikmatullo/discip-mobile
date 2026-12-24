import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button, DialogFrame } from "./components";
import { ConfirmRequest as Request, setConfirmHandler } from "./confirm-bus";

export { confirm } from "./confirm-bus";

export function ConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setConfirmHandler((r) => {
      setRequest(r);
      setVisible(true);
    });
    return () => setConfirmHandler(null);
  }, []);

  const close = () => setVisible(false);

  return (
    <DialogFrame
      visible={visible}
      onClose={close}
      title={request?.title ?? ""}
      description={request?.message}
      showClose={false}
    >
      <View style={{ gap: 8 }}>
        <Button
          title={request?.confirmLabel ?? "O'chirish"}
          variant={request?.destructive === false ? "primary" : "destructive"}
          onPress={() => {
            close();
            request?.onConfirm();
          }}
        />
        <Button title="Bekor qilish" variant="outline" onPress={close} />
      </View>
    </DialogFrame>
  );
}
