# Google Calendar & Background Sync Setup Guide

This guide details how to connect your slot booking website to your Google Calendar so appointments are synchronized automatically in real-time in the background (no manual GitHub redirects or issue creation required by visitors!).

---

## 🛠️ Step 1: Create a Google Cloud Project & Service Account

Since this backend runs entirely on GitHub Actions, we authenticate using a secure **Google Service Account** (a bot account that you grant access to).

1. **Open Google Cloud Console:**
   * Go to [Google Cloud Console](https://console.cloud.google.com/).
   * Create a new project (e.g., `sahooshuvranshu-booking`).

2. **Enable Google Calendar API:**
   * In the top search bar, type **Google Calendar API**.
   * Click on the API from the search results and click **Enable**.

3. **Create a Service Account:**
   * Go to **Navigation Menu (☰)** -> **IAM & Admin** -> **Service Accounts**.
   * Click **➕ Create Service Account** at the top.
   * Provide a Service Account name (e.g., `booking-calendar-sync`).
   * Click **Create and Continue**, then click **Continue** (no special roles are needed).
   * Click **Done**.

4. **Generate the Key File (JSON):**
   * In the Service Accounts list, click on the email address of the account you just created.
   * Go to the **Keys** tab.
   * Click **Add Key** -> **Create new key**.
   * Select **JSON** as the key type and click **Create**.
   * A JSON file will download to your computer. **Keep this file secure!**

---

## 📅 Step 2: Share Your Google Calendar with the Service Account

By default, the Service Account has no access to your calendar. You must grant it write access.

1. **Get the Service Account Email:**
   * Open the downloaded JSON key file and copy the value of `"client_email"` (it will look like `booking-calendar-sync@your-project-id.iam.gserviceaccount.com`).

2. **Grant Calendar Permissions:**
   * Open [Google Calendar](https://calendar.google.com/).
   * On the left sidebar under "My calendars", hover over your calendar, click the three dots (⋮), and select **Settings and sharing**.
   * Scroll down to the **Share with specific people or groups** section.
   * Click **➕ Add people**.
   * Paste the copied `"client_email"` address.
   * Change permissions to: **Make changes to events** (required for creating appointments).
   * Click **Send**.

---

## 🚀 Step 3: Deploy the Apps Script Proxy (Seamless Background Booking)

To trigger GitHub Actions from the background without redirecting the user to GitHub's website, we use a free **Google Apps Script Web App** to act as a secure intermediary holding your GitHub token.

1. Go to [Google Apps Script Dashboard](https://script.google.com/).
2. Click **➕ New Project**.
3. Replace the default code with the following script:

```javascript
function doPost(e) {
  // Retrieve the GitHub Token securely stored in Script Properties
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

4. **Add your GitHub Personal Access Token (PAT):**
   * Go to **Project Settings** (the gear icon on the left).
   * Scroll down to **Script Properties** and click **Add script property**.
   * Set Property to: `GITHUB_TOKEN`.
   * Set Value to: *Your GitHub Personal Access Token (with `contents: write` permissions).*
   * Click **Save script properties**.

5. **Deploy as a Web App:**
   * Click **Deploy** -> **New deployment** (top right).
   * Select **Web app** as the deployment type (click the gear icon).
   * Set **Execute as:** `Me (your-email@gmail.com)`.
   * Set **Who has access:** `Anyone` (this lets the booking form call it).
   * Click **Deploy**.
   * Copy the **Web App URL** provided at the end.

6. **Add the URL to your webpage:**
   * Open [slot/index.html](file:///d:/Projects/SahooShuvranshu%20Website/slot/index.html) and replace `https://script.google.com/macros/s/YOUR_APPS_SCRIPT_DEPLOYMENT_ID/exec` with your copied Web App URL.

---

## 🔑 Step 4: Add Secrets to GitHub

Your credentials must be stored securely as GitHub Repository Secrets to protect your private key.

1. Go to your GitHub repository: `SahooShuvranshu/slot` (or the repository running the action).
2. Go to **Settings** -> **Secrets and variables** -> **Actions**.
3. Click **New repository secret** and add the following two keys:

### Secret 1: `GOOGLE_SERVICE_ACCOUNT_KEY`
* **Value:** Open the downloaded JSON key file, copy **everything** inside it, and paste it directly.

### Secret 2: `GOOGLE_CALENDAR_ID`
* **Value:** Your calendar email address (e.g., `your-email@gmail.com`). 
  * *Note: If you are using your default calendar, you can also just type `primary`.*

### Secret 3: `SMTP_SERVER`
* **Value:** Your SMTP host server address (e.g., `smtp.gmail.com`).

### Secret 4: `SMTP_PORT`
* **Value:** Your SMTP server port (usually `587` for TLS or `465` for SSL).

### Secret 5: `SMTP_USERNAME`
* **Value:** Your email address (e.g., `your-email@gmail.com`).

### Secret 6: `SMTP_PASSWORD`
* **Value:** Your email account password (or a **Google App Password** if you use Gmail).

---

## 🤝 Step 5: How Meeting Links are Managed

The booking system generates links based on the platform selected by the user:

### 1. Google Meet
* **Link Generation:** Google Calendar API handles link generation on Google's servers. 
* **Details:** The sync script automatically requests event conferencing. A unique Google Meet invitation link is generated and attached to the calendar entry immediately.

### 2. Jitsi Meet
* **Link Generation:** Jitsi Meet is fully open-source and creates rooms dynamically.
* **Details:** The system creates a unique URL on the public server:
  `https://meet.jit.si/SahooShuvranshu-Booking-[Timestamp]-[RandomCode]`
  This link is added as the event `LOCATION` in your Google Calendar and `.ics` files.

### 3. Zoom
* **Link Generation:** Free API generation for Zoom requires complex OAuth configurations.
* **Fallback Setup:** If you wish to use Zoom, edit your personal meeting room link directly in [slot/scripts/sync_google_calendar.js](file:///d:/Projects/SahooShuvranshu%20Website/slot/scripts/sync_google_calendar.js) (Line 101):
  ```javascript
  location = "https://zoom.us/j/YOUR_PERSONAL_ROOM_ID";
  ```
