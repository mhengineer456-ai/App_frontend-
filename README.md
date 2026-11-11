# MaterialScan Mobile App (React Native + Expo)

A production-ready cross-platform mobile application for tracking and scanning material lots, built with **Expo SDK 58**, **TypeScript**, **React Navigation**, **TanStack Query**, and **Zustand**.

---

## 🛠 Tech Stack

- **Framework**: Expo (SDK 58), React Native 0.88, TypeScript
- **Navigation**: React Navigation 7 (Native-Stack + Bottom-Tabs) with role-based routing
- **Data & State**: TanStack Query v5 (infinite scroll, caching, pull-to-refresh) + Zustand (auth & theme state)
- **Networking**: Axios with automatic token refresh queue (401 interceptor)
- **Token Security**: `expo-secure-store` for access and refresh tokens (never unencrypted AsyncStorage)
- **Barcode & QR Scanning**: `expo-camera` (`CameraView`) with laser overlay and `expo-haptics` vibration
- **Push Notifications**: `react-native-onesignal` with safe dev/simulator fallback
- **Analytics & Charts**: `react-native-gifted-charts` (bar chart & donut chart) + `react-native-svg`
- **Design & Form**: Google Inter font, LinearGradient, Reanimated, NetInfo offline banner, date-fns, react-hook-form + Zod

---

## 🚀 Getting Started

### 1. Install Dependencies
```bash
cd mobile
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Set the variables in `mobile/.env`:
```env
# Use 10.0.2.2 when running inside the standard Android Emulator:
EXPO_PUBLIC_API_URL=http://10.0.2.2:3000

# Use your PC LAN IP (e.g. http://192.168.1.50:3000) when running on a physical phone:
# EXPO_PUBLIC_API_URL=http://192.168.1.50:3000

# Optional OneSignal App ID for push notifications
EXPO_PUBLIC_ONESIGNAL_APP_ID=
```

---

## 📱 Running the App

### Start Expo Development Server
```bash
npm start
# or: npx expo start
```
From the interactive CLI:
- Press `a` to open in Android Emulator
- Press `i` to open in iOS Simulator (macOS only)
- Press `w` to open in Web browser
- Scan the QR code using the Expo Go or custom dev client app

---

## 🏗 Building with EAS (Expo Application Services)

### Prerequisites
Install EAS CLI globally and log in:
```bash
npm install -g eas-cli
eas login
```

### 1. Build Development Client (Required for OneSignal Push)
```bash
eas build -p android --profile development
```
This builds an APK with native OneSignal and Camera modules linked.

### 2. Build Shareable APK (Preview Profile)
```bash
eas build -p android --profile preview
```
Produces a standalone `.apk` you can install on any Android device without Expo Go.

### 3. Production Build
```bash
eas build -p android --profile production
```

---

## 🔔 OneSignal Push Notification Setup

1. Create a free account at [onesignal.com](https://onesignal.com) and create a **New App/Platform**.
2. **Android**: Provide your Firebase Cloud Messaging (FCM) credentials in the OneSignal platform wizard.
3. **iOS**: Upload your Apple Push Notification service (APNs) p8 key.
4. Copy your OneSignal **App ID** into `backend/.env` and `mobile/.env`:
   ```env
   EXPO_PUBLIC_ONESIGNAL_APP_ID=your-onesignal-app-id
   ```

### How to Test the Re-Scan Notification Flow
1. Sign in as an **Admin** user.
2. Sign in as a **Standard User** (on another device or simulator).
3. The standard user scans (or manually enters) lot `LOT-1001` and marks it **Completed**.
4. A second user (or admin) scans `LOT-1001` again.
5. The backend triggers a push notification:
   > *"Lot LOT-1001 has been scanned again by [User Name]"*
6. The original scanner and all admins receive the alert in real time and see it on the **Alerts** tab with an unread badge.
7. Tapping the alert opens the **Lot Timeline** showing the red re-scan warning banner.

---

## 🧪 Testing & Verification

Run TypeScript compiler check (0 errors):
```bash
npm run typecheck
```

Run Jest unit test suite:
```bash
npm test
```

Run Expo Doctor dependency health check:
```bash
npx expo-doctor
```

---

## 📂 Project Structure

```
mobile/
├── assets/                  # Icons and images
├── src/
│   ├── api/                 # Axios client, typed endpoints & data contracts
│   │   ├── client.ts        # 401 interceptor with single in-flight refresh queue
│   │   ├── endpoints.ts     # All auth, scans, materials, users, notifications endpoints
│   │   └── types.ts         # TypeScript models
│   ├── components/          # Reusable design system components
│   │   ├── Button.tsx       # Accessible button (>= 48px tap target)
│   │   ├── Card.tsx         # Surface card with light/dark styling
│   │   ├── ConfirmDialog.tsx# Modal confirmation for destructive actions
│   │   ├── OfflineBanner.tsx# Connectivity indicator
│   │   ├── ScanListItem.tsx # Scan summary item
│   │   ├── StatCard.tsx     # Animated counter statistics card
│   │   ├── StatusChip.tsx   # Dot + label status pill
│   │   └── Toast.tsx        # Animated feedback helper
│   ├── navigation/          # React Navigation stacks & guards
│   │   ├── RootNavigator.tsx# Auth vs Role-based tabs routing
│   │   ├── UserTabs.tsx     # Home, Scan modal trigger, Alerts, Profile
│   │   └── AdminTabs.tsx    # Dashboard, Scans, Users, Alerts, Profile
│   ├── screens/
│   │   ├── admin/           # Dashboard, All Scans, Lot Detail timeline, Users
│   │   ├── auth/            # Splash, 3-slide Onboarding, Login, Register
│   │   ├── notifications/   # Grouped Alerts (Today / Earlier)
│   │   ├── profile/         # Profile, Theme selector, Password change, Logout
│   │   ├── scanner/         # CameraView scanner & Confirm scan bottom sheet
│   │   └── user/            # User Home with infinite scroll & mini stats
│   ├── store/               # Zustand stores (authStore with SecureStore, themeStore)
│   ├── theme/               # Colors, typography, spacing, shadows tokens
│   └── utils/               # Status helpers, date formatters, OneSignal wrapper
└── __tests__/               # Jest test suites (refresh interceptor & status helpers)
```
