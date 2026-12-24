import { Icon } from "../ui/icon";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as yup from "yup";
import { ApiError, errorMessage } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useFormValidation } from "../lib/use-form-validation";
import { emailSchema } from "../lib/validation";
import { Button, Card, CheckBox, Field, Input, T } from "../ui/components";
import { BrandLogo } from "../ui/screen";
import { useTheme } from "../ui/theme";
import { toast } from "../ui/toast";

const loginSchema = yup.object({
  email: emailSchema,
  password: yup.string().required("Parolni kiriting"),
});

export default function LoginScreen() {
  const { login } = useAuth();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [credentialsError, setCredentialsError] = useState<string>();
  const { errors, validate } = useFormValidation(loginSchema, { email, password });

  const submit = async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const user = await login(email.trim(), password, rememberMe);
      toast.success(`Xush kelibsiz, ${user.name}!`);
    } catch (error) {
      if (error instanceof ApiError && error.code === "INVALID_CREDENTIALS") {
        setCredentialsError("Email yoki parol noto'g'ri");
        return;
      }
      toast.error(errorMessage(error, "Kirish muvaffaqiyatsiz"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* iOS insets the scroll view for the keyboard and scrolls only when the
          focused field would be covered, so the centred form does not jump up. */}
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <View style={{ alignItems: "center", marginBottom: 28 }}>
          <BrandLogo size={52} />
          <T muted style={{ marginTop: 12 }}>
            Davom etish uchun hisobingizga kiring
          </T>
        </View>

        <Card style={{ padding: 18 }}>
          <Field label="Email" required error={errors.email}>
            <Input
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setCredentialsError(undefined);
              }}
              placeholder="demo@discip.uz"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              error={!!errors.email}
            />
          </Field>
          <Field label="Parol" required error={errors.password ?? credentialsError}>
            <Input
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                setCredentialsError(undefined);
              }}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={submit}
              error={!!(errors.password ?? credentialsError)}
              right={
                <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                  <Icon name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.mutedFg} />
                </Pressable>
              }
            />
          </Field>
          <Pressable onPress={() => setRememberMe((v) => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 18 }}>
            <CheckBox checked={rememberMe} onPress={() => setRememberMe((v) => !v)} />
            <T>Meni eslab qol</T>
          </Pressable>
          <Button title={loading ? "Kirilmoqda..." : "Kirish"} onPress={submit} loading={loading} />
        </Card>

        <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 18, gap: 4 }}>
          <T muted>Hisobingiz yo'qmi?</T>
          <Link href="/register" replace>
            <T weight="700">Ro'yxatdan o'tish</T>
          </Link>
        </View>
      </ScrollView>
    </View>
  );
}
