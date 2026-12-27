# SnakePLUS iOS App Store Guide

This guide walks you through submitting **SnakePLUS** to the Apple App Store even if you have never published an app before.

## What is already done for you

You do not need to redo any of these steps.

- **Capacitor 8** wraps your web game inside a real iOS app using Swift Package Manager (no CocoaPods needed).
- **Bundle ID** is set to `com.henryayay.snakeplus`. Change it before your first upload if you want a different ID, because Apple locks it forever after you register it.
- **App name** is `SnakePLUS`.
- **App version** is `1.0.0` (Build `1`).
- **Device target** is set to iPhone only so you only need one set of screenshots for your first release. You can turn on iPad later in Xcode.
- **App Icon** (`1024x1024` RGB PNG with no transparency) was generated from `assets/app-icon-source.png` (along with matching web/PWA icons).
- **Launch Screen** uses your dark `#0d0d12` background with the SnakePLUS icon centered.
- **Status bar** uses white text on the dark background.
- **Export compliance** (`ITSAppUsesNonExemptEncryption`) is set to `false`, so Apple will not ask the encryption question on every upload.
- **Privacy manifest** (`ios/App/App/PrivacyInfo.xcprivacy`) declares zero tracking and zero collected data.
- **Privacy policy page** is at `public/privacy.html`. Once you push to GitHub Pages, it goes live at `https://henryayay.github.io/Snake-/privacy.html`.
- **Capacitor build mode** (`npm run ios:sync`) builds your game without the web service worker and copies it into `ios/App/App/public`.

## No Mac? Use Codemagic (already configured)

This repo includes [codemagic.yaml](../codemagic.yaml), so you do not need a Mac or Xcode installed.

1. Sign up for the **Apple Developer Program** ($99/year) at `https://developer.apple.com/programs/`.
2. In App Store Connect (`https://appstoreconnect.apple.com/`), go to **Users and Access > Integrations > App Store Connect API** and create a key with the **App Manager** role. Download the `.p8` file right away and note the **Key ID** and **Issuer ID**.
3. Create your app listing in App Store Connect using Bundle ID `com.henryayay.snakeplus`, name `SnakePLUS`, and Privacy Policy URL `https://henryayay.github.io/Snake-/privacy.html`.
4. Sign up free at `https://codemagic.io/` with GitHub and connect `Henryayay/Snake-`.
5. In Codemagic, open **Team Settings > Integrations > Developer Portal / App Store Connect**, add your API key, and name it **`codemagic_asc_key`** (must match `codemagic.yaml` exactly).
6. Click **Start new build**, pick **`SnakePLUS iOS App Store`**, and wait about 5 to 10 minutes. Codemagic runs your tests, builds the Capacitor iOS app on a cloud Mac, signs it, and uploads it straight to App Store Connect.

If you later switch to a real Mac, follow the manual Xcode steps below.

## The one thing Windows cannot do

Apple only lets **Xcode** build and upload iOS apps. Xcode only runs on **macOS**.

You have two options to finish the final upload step:

1. **Use a Mac** (your own, a friend's, or a library/school Mac) with **Xcode 26 or newer**. Apple requires Xcode 26 or later for App Store submissions starting April 28, 2026.
2. **Rent a cloud Mac** for an hour or a day (for example MacStadium, MacinCloud, or Codemagic) so you can log in from your Windows browser and open Xcode.

## Step 1. Sign up for the Apple Developer Program

1. Go to https://developer.apple.com/programs/.
2. Sign in with your Apple Account (or make one).
3. Pay the annual fee ($99 USD per year).
4. Wait until Apple approves your account. This usually takes a few minutes to 48 hours.

## Step 2. Push this project to GitHub

From your Windows computer, commit and push your changes so two things happen:

- Your Mac (or cloud Mac) can download the ready-made `ios/` folder.
- GitHub Pages publishes your privacy policy at `https://henryayay.github.io/Snake-/privacy.html`.

Check that link in your browser after pushing. Apple rejects apps whose privacy policy link is broken.

## Step 3. Copy the project onto the Mac and open Xcode

On the Mac, open the Terminal app and run these commands one at a time:

```bash
git clone https://github.com/Henryayay/Snake-.git
cd Snake-
npm install
npm run ios:sync
npm run ios:open
```

`npm run ios:open` opens **Xcode** with your SnakePLUS project already loaded. Wait a minute for Xcode to download Capacitor packages automatically via Swift Package Manager.

## Step 4. Sign the app with your Apple account in Xcode

Signing proves to Apple that you made the app.

1. In Xcode's left sidebar, click **App** (the blue icon at the very top).
2. Under **TARGETS**, click **App**.
3. Click the **Signing & Capabilities** tab.
4. Check **Automatically manage signing**.
5. Click the **Team** dropdown and pick your Apple Developer account (you may need to click **Add an Account...** and sign in first).
6. Confirm **Bundle Identifier** is `com.henryayay.snakeplus`. If Xcode says the ID is already taken, change the last part (for example `com.yourname.snakeplus`) and match `appId` in `capacitor.config.ts`.

## Step 5. Test the game on your real iPhone

1. Plug your iPhone into the Mac with a USB cable and tap **Trust** on the phone.
2. On your iPhone, turn on **Settings > Privacy & Security > Developer Mode** if prompted.
3. At the top of Xcode, pick your iPhone from the device dropdown next to **App**.
4. Click the **Play** button.
5. Play a full round on your phone. Check swiping, sound, mute toggle, pausing, theme switching, and making sure nothing is hidden behind the notch or home bar.

## Step 6. Upload your build to Apple

1. At the top of Xcode, change the device dropdown from your iPhone to **Any iOS Device (arm64)**.
2. In the top menu bar, click **Product > Archive**.
3. Wait 1 to 3 minutes until the **Archives** window pops up.
4. Click **Distribute App**.
5. Choose **App Store Connect**, then click **Upload**.
6. Keep the default checkboxes and click **Upload** again.
7. Wait for the green checkmark. Apple takes about 5 to 15 minutes to process the build.

## Step 7. Create the app listing in App Store Connect

1. Open https://appstoreconnect.apple.com/ and sign in.
2. Click **Apps**, click the **+** button, and choose **New App**.
3. Fill in the popup:
   - **Platforms:** iOS
   - **Name:** `SnakePLUS` (if taken, try `SnakePLUS Match-3 Arcade`)
   - **Primary Language:** English (U.S.)
   - **Bundle ID:** pick `com.henryayay.snakeplus`
   - **SKU:** `snakeplus-ios-1` (any short internal label)
   - **User Access:** Full Access
4. Click **Create**.

## Step 8. Take iPhone screenshots

Apple requires screenshots showing the real game running (not mockups with fake art).

The easiest way on a Mac:

1. In Xcode, pick **iPhone 16 Pro Max** (or the largest available 6.9-inch iPhone simulator) and click **Play**.
2. In the Simulator window, press **Command + S** to save crisp screenshots to your Desktop.
3. Take 3 to 5 screenshots: title screen, active snake with apples in the belly, a Combo Shatter moment, and the settings or game over screen.
4. Drag those PNGs into the **6.9" Display** slot in App Store Connect.

## Step 9. Copy and paste your store details

You can paste these straight into App Store Connect and tweak them if you like.

- **Subtitle (max 30 chars):** `Match-3 Snake Arcade`
- **Promotional Text:** `Classic 16x16 Snake with Match-3 belly digestion, Gold Tail scales, and untimed Combo Shatters.`
- **Description:**

  ```text
  SnakePLUS pairs classic 16x16 Snake with front-loaded Match-3 digestion.

  Every apple you eat loads right behind your head. Line up three of the same color to pop them and fuse a permanent Gold Tail scale. Pop another Match-3 within 3 apples to build an untimed Combo Chain and shatter your Gold Tail scales for big bonus points.

  Features:
  - 4 distinct colorblind-friendly apple shapes and colors
  - Rainbow wildcard apples every 2 Match-3 pops
  - Smooth flick and 1-stroke U-turn swipe controls with Low, Mid, and High sensitivity
  - Daily Challenge mode and classic Overgrowth mode
  - 4 retro color palettes and synthesized arcade sound
  - Plays completely offline with no ads, accounts, or tracking
  ```

- **Keywords (max 100 chars):** `snake,match 3,arcade,retro,puzzle,offline,combo,pixel,grid,classic`
- **Support URL:** `https://github.com/Henryayay/Snake-/issues`
- **Primary Category:** `Games` (Subcategory: `Arcade` or `Puzzle`)
- **Price:** `Free` (or pick a price under **Pricing and Availability**)
- **Privacy Policy URL:** `https://henryayay.github.io/Snake-/privacy.html`

## Step 10. Answer the Apple questionnaires

- **App Privacy:** Click **Get Started**, choose **No, we do not collect data from this app**, then click **Publish**.
- **Age Rating:** Answer **No** to every violence, gambling, mature, and web access question. You will get the lowest rating (4+).
- **Content Rights:** Answer **No** (no third-party copyrighted content).
- **App Review Information:** Uncheck **Sign-in required**. In Notes, write: `Offline arcade game. No login, account, or internet connection required. Swipe anywhere on the screen to steer.`

## Step 11. Attach the build and hit Submit

1. Under the **Build** section on your app version page, click **+** and choose the build you uploaded in Step 6.
2. Click **Save**.
3. Click **Add for Review**, then **Submit to App Review**.
4. Wait for Apple's email. First-time reviews usually take 1 to 3 days.

## How to update the app later

Whenever you change your game code:

1. Bump `version` in `package.json` if it is a new feature release.
2. On the Mac, run `git pull`, then `npm run ios:sync`, then `npm run ios:open`.
3. In Xcode under **General**, bump **Build** from `1` to `2` (every upload needs a higher build number).
4. Click **Product > Archive** and upload again.

## Quick reference for files we added or changed

| File | What it does |
| --- | --- |
| `capacitor.config.ts` | Main Capacitor settings (app ID, name, `#0d0d12` background, safe area mode). |
| `ios/` | The native Xcode project ready to open on a Mac. |
| `ios/App/App/Info.plist` | Display name, orientations, dark status bar text, and `ITSAppUsesNonExemptEncryption = false`. |
| `ios/App/App/PrivacyInfo.xcprivacy` | Apple privacy manifest declaring zero tracking and zero collected data. |
| `ios/App/App/Assets.xcassets/` | `1024x1024` opaque app icon and `#0d0d12` launch screen images. |
| `scripts/generate-ios-assets.py` | Regenerates iOS App Icon, splash screens, and web/PWA PNG icons from `assets/app-icon-source.png`. |
| `public/privacy.html` | Simple privacy policy page hosted automatically on GitHub Pages. |
| `vite.config.ts` | Skips the PWA service worker only when building with `--mode capacitor`. |
| `package.json` | Adds `ios:sync`, `ios:open`, and `ios:assets` scripts. |
