# Discip — iOS ilova (Expo)

`intizom-client` web ilovasining mobil (React Native / Expo SDK 58) versiyasi.
Server va baza Hetznerda qoladi: ilova `https://discip.uz/api/v1` ga ulanadi.

## iPhone'da Expo Go orqali ochish

1. iPhone'ga App Store'dan **Expo Go** ni o'rnating.
2. Kompyuterda:

   ```bash
   cd intizom-mobile
   npm install
   npx expo start
   ```

3. Terminalda chiqqan QR kodni iPhone **Kamera** ilovasi bilan skanerlang, so'ng "Expo Go'da ochish" ni bosing.

Telefon va kompyuter bitta Wi-Fi tarmog'ida bo'lishi kerak. Ulanmasa: `npx expo start --tunnel`.

## Boshqa serverga ulash (ixtiyoriy)

`.env` fayli yarating:

```
EXPO_PUBLIC_API_URL=http://192.168.1.10:4000/api/v1
```

## Tuzilma

- `src/app/` — ekranlar (Expo Router): `(tabs)/index` Odatlar, `expenses` Xarajatlar, `todos` Rejalar, `debts` Qarzlar/Kreditlar, `profile`, `stats`, `login`, `register`
- `src/lib/` — API, autentifikatsiya (token iOS Keychain'da, `expo-secure-store`), ma'lumot modullari
- `src/ui/` — tema (yorug'/qorong'i), komponentlar, taqvim, toast

## Tekshirish

```bash
npx tsc --noEmit
npx expo-doctor
```
