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
import { Button, Card, Field, Input, T } from "../ui/components";
import { BrandLogo } from "../ui/screen";
import { useTheme } from "../ui/theme";
import { toast } from "../ui/toast";

const registerSchema = yup.object({
  name: yup.string().trim().required("Ismingizni kiriting").max(120, "Ism juda uzun"),
  email: emailSchema,
  password: yup.string().required("Parolni kiriting").min(8, "Kamida 8 ta belgi bo'lishi kerak").max(128, "Ko'pi bilan 128 ta belgi"),
});

export default function RegisterScreen() {
  const { register } = useAuth();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [emailTaken, setEmailTaken] = useState<string>();
  const { errors, validate } = useFormValidation(registerSchema, { name, email, password });

  const submit = async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const user = await register(name.trim(), email.trim(), password);
      toast.success(`Xush kelibsiz, ${user.name}!`);
    } catch (error) {
      if (error instanceof ApiError && error.code === "EMAIL_ALREADY_EXISTS") {
        setEmailTaken("Bu email bilan hisob allaqachon mavjud");
        return;
      }
      toast.error(errorMessage(error, "Ro'yxatdan o'tib bo'lmadi"));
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
            Yangi hisob yarating
          </T>
        </View>

        <Card style={{ padding: 18 }}>
          <Field label="Ism" required error={errors.name}>
            <Input value={name} onChangeText={setName} placeholder="Ismingiz" textContentType="name" error={!!errors.name} />
          </Field>
          <Field label="Email" required error={errors.email ?? emailTaken}>
            <Input
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setEmailTaken(undefined);
              }}
              placeholder="ism@mail.com"
              keyboardType="email-address"
              autoCapitalize="none"
              textContentType="emailAddress"
              error={!!(errors.email ?? emailTaken)}
            />
          </Field>
          <Field label="Parol" required error={errors.password}>
            <Input
              value={password}
              onChangeText={setPassword}
              placeholder="Kamida 8 ta belgi"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={submit}
              error={!!errors.password}
              right={
                <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                  <Icon name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.mutedFg} />
                </Pressable>
              }
            />
          </Field>
          <Button title={loading ? "Yaratilmoqda..." : "Ro'yxatdan o'tish"} onPress={submit} loading={loading} style={{ marginTop: 4 }} />
        </Card>

        <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 18, gap: 4 }}>
          <T muted>Hisobingiz bormi?</T>
          <Link href="/login" replace>
            <T weight="700">Kirish</T>
          </Link>
        </View>
      </ScrollView>
    </View>
  );
}
