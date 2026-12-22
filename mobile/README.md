# Neptune for iOS

The Expo (React Native) app for Neptune. It reads the website's JSON API
(`/api/v1`, see `../lib/mobileApi.ts`) and signs in with the same Clerk
accounts, so Pro bought on the web unlocks here.

## Run it

Requires Xcode with an iOS Simulator. Sign in with Apple and Apple Maps use
native code that Expo Go doesn't include, so this uses a development build:

```sh
cd mobile
npm install
npx expo run:ios        # first time, or after adding a native package
npx expo start          # afterwards: press i
```

`mobile/.env.local` (git-ignored) points the app at your local web server:

```
EXPO_PUBLIC_API_URL=http://localhost:3000
EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_…   # same key as the web's .env.local
```

Run the web app (`npm run dev` in the repo root) alongside it. Leave
`EXPO_PUBLIC_API_URL` out to use production.

## Layout

- `src/app/` routes only (Expo Router): tabs for Search, Map and My Beaches;
  shared `beach/[slug]` and `account` screens; a `sign-in` modal.
- `src/state/my-beaches.ts` starred beaches, kept on the phone (as the site
  keeps them in the browser).
- `src/screens/` the screens those routes render.
- `src/api/` the API client and response types. The types are copied from the
  server: change `../lib/mobileApi.ts` and `src/api/types.ts` together.

## Checks

```sh
npm run typecheck && npm run lint && npx expo-doctor
```
