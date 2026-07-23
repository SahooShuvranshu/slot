# 📅 Complete Setup Guide: Google Calendar & SMTP Sync

This guide provides step-by-step instructions to configure your slot booking system. Once completed, appointments scheduled on your website will automatically:
1. Sync to your **Google Calendar** in real-time.
2. Generate **Google Meet** links automatically if selected.
3. Dispatch **SMTP Confirmation Emails** to both you and the booker in the background.

---

## 🛠️ Step 1: Create a Google Cloud Project & Service Account

A Google Service Account is a special "bot" account that allows GitHub Actions to securely interact with your Google Calendar API without exposing your personal Google password.

1. **Open the Google Cloud Console:**
   * Go to the [Google Cloud Console](https://console.cloud.google.com/).
   * If you don't have a project, click the project dropdown in the top-left and select **New Project**. Name it `slot-booking` and click **Create**.

2. **Enable the Google Calendar API:**
   * In the top search bar, type **Google Calendar API**.
   * Click on the API from the list and click the blue **Enable** button.

3. **Create the Service Account:**
   * Go to the Navigation Menu (☰) in the top-left corner -> **IAM & Admin** -> **Service Accounts**.
   * Click **➕ Create Service Account** at the top.
   * Enter a name (e.g., `calendar-bot`).
   * Click **Create and Continue**, then click **Continue** (you do not need to assign project roles).
   * Click **Done**.

4. **Download the Service Account Key:**
   * In the Service Accounts list, click on the email address of the account you just created.
   * Go to the **Keys** tab at the top.
   * Click **Add Key** -> **Create new key**.
   * Choose **JSON** and click **Create**.
   * A JSON file will download to your computer. Keep this file safe; you will need to copy its contents in Step 3.

---

## 📅 Step 2: Share Your Primary Google Calendar

By default, the Service Account has no access to your calendar. You must grant it permission to write events to your calendar.

1. **Copy the Service Account Email:**
   * Open the downloaded JSON key file and copy the value of `"client_email"` (it will look like `calendar-bot@your-project-id.iam.gserviceaccount.com`).

2. **Add the Service Account to Google Calendar:**
   * Open [Google Calendar](https://calendar.google.com/).
   * On the left sidebar under "My calendars", hover over your primary calendar (usually named after you), click the three dots (⋮), and select **Settings and sharing**.
   * Scroll down to the **Share with specific people or groups** section.
   * Click **➕ Add people**.
   * Paste the copied `"client_email"` address.
   * Under **Permissions**, select **Make changes to events**.
     * *Note: If you select "See all event details", the sync will fail because the bot will not have permission to write new events.*
   * Click **Send**.

---

## 📧 Step 3: Configure SMTP Email Credentials

The booking system sends confirmation emails when bookings succeed. You will need to obtain SMTP credentials from your email provider:

### If using Zoho Mail with your custom domain:
1. Go to your [Zoho Mail Security Center](https://accounts.zoho.com/).
2. Enable **Two-Factor Authentication (TFA)** if it is not already active.
3. Scroll to the **App Passwords** section and click **Generate New Password**.
4. Enter a name (e.g., `GitHub Actions Booking`) and click **Generate**.
5. Copy the generated **app-specific password**. This will be your `SMTP_PASSWORD`.
6. Your Zoho SMTP details:
   * **SMTP Host:** `smtp.zoho.com` (or `smtp.zoho.in` if your account is registered in India, or `smtp.zoho.eu` in Europe).
   * **SMTP Port:** `465` (SSL) or `587` (TLS).
   * **SMTP Username:** Your custom domain email address (e.g., `contact@sahooshuvranshu.is-a.dev`).

---

## 🔑 Step 4: Add Secrets to GitHub

Your private keys and credentials must be stored securely. Do **not** commit them to your repository files.

1. Go to your repository on GitHub: `SahooShuvranshu/slot`.
2. Go to **Settings** -> **Secrets and variables** -> **Actions**.
3. Click **New repository secret** and add the following keys:

| Secret Name | Description / Value to Paste |
| :--- | :--- |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Open the downloaded JSON key file, copy **everything** inside it, and paste it. |
| `GOOGLE_CALENDAR_ID` | Type `primary` (to sync with your main calendar) or your Gmail address. |
| `SMTP_SERVER` | Type `smtp.zoho.com` (or `smtp.zoho.in`). |
| `SMTP_PORT` | Type `465` (secure SSL connection) or `587` (TLS connection). |
| `SMTP_USERNAME` | Your custom Zoho domain email (e.g., `contact@sahooshuvranshu.is-a.dev`). |
| `SMTP_PASSWORD` | Paste the **app-specific password** generated in Step 3. |

---

## 🚀 Step 5: Deploy the Background Proxy (Google Apps Script)

To process bookings in the background without exposing your keys or redirecting users to GitHub's website, deploy a Google Apps Script Web App:

1. Go to [Google Apps Script](https://script.google.com/).
2. Click **➕ New Project**.
3. Replace the default code with the following:

```javascript
function doPost(e) {
  var token = PropertiesService.getScriptProperties().getProperty("GITHUB_TOKEN");
  var owner = "SahooShuvranshu";
  var repo = "slot";
  
  var payload = JSON.parse(e.postData.contents);
  
  var url = "https://api.github.com/repos/" + owner + "/" + repo + "/dispatches";
  var options = {
    "method": "post",
    "headers": {
      "Authorization": "token " + token,
      "Accept": "application/vnd.github.v3+json",
      "User-Agent": "GoogleAppsScriptProxy"
    },
    "contentType": "application/json",
    "payload": JSON.stringify({
      "event_type": "new_booking",
      "client_payload": payload
    }),
    "muteHttpExceptions": true
  };
  
  var response = UrlFetchApp.fetch(url, options);
  return ContentService.createTextOutput(JSON.stringify({
    status: response.getResponseCode(),
    body: response.getContentText()
  })).setMimeType(ContentService.MimeType.JSON);
}
```

4. **Add your GitHub Personal Access Token:**
   * Go to **Project Settings** (the gear icon on the left).
   * Scroll down to **Script Properties** and click **Add script property**.
   * Set Property: `GITHUB_TOKEN`.
   * Set Value: *Your GitHub Personal Access Token (created with `repo` or `contents: write` permissions).*
   * Click **Save script properties**.

5. **Deploy the Web App:**
   * Click **Deploy** -> **New deployment**.
   * Click the gear icon next to "Select type" and choose **Web app**.
   * Set **Execute as:** `Me (your-email@gmail.com)`.
   * Set **Who has access:** `Anyone`.
   * Click **Deploy**, authorize permissions if requested, and copy the **Web App URL**.

6. **Link Web App in code:**
   * Open [slot/index.html](file:///d:/Projects/SahooShuvranshu%20Website/slot/index.html) and replace `https://script.google.com/macros/s/YOUR_APPS_SCRIPT_DEPLOYMENT_ID/exec` with your copied Web App URL.
