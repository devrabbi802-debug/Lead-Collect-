# MapLead — Google Maps Lead Extractor (Chrome Extension)

ক্যাটাগরি আর লোকেশন দিলেই Google Maps থেকে ব্যবসার **নাম, ক্যাটাগরি, ফোন, ঠিকানা, ওয়েবসাইট আছে কি নেই, রেটিং, রিভিউ ও কোম্পানির বর্ণনা** সংগ্রহ করে। ব্যবসার ওয়েবসাইট থাকলে সেখান থেকে **ইমেইল, লোগো, কোম্পানির ডেসক্রিপশন ও সোশ্যাল প্রোফাইল** খুঁজে বের করে একটি পরিষ্কার **Excel (.xlsx)** ফাইলে দেয় — লোগো Excel-এর ভেতরে এমবেড করা অবস্থায়।

> সব ডেটা আসে পাবলিক সোর্স থেকে। কোনো ডেটা বানিয়ে (fake) দেখানো হয় না — ইমেইল/লোগো না পেলে সেটি ফাঁকা থাকে।

![MapLead ড্যাশবোর্ড — Results টেবিল](docs/dashboard.png)

*ড্যাশবোর্ডের Results অংশ (UI প্রিভিউ — ডেমো ডেটা দিয়ে তৈরি স্ক্রিনশট; আসল সার্চে ডেটা সরাসরি Google Maps ও ব্যবসার ওয়েবসাইট থেকে আসে)।*

---

## কী কী পাবেন

- **দুই রকম সোর্স**
  - **Google Maps (Free · no key):** আপনার স্বাভাবিক Chrome ব্রাউজার থেকে পাবলিক Maps ফলাফল পড়ে। প্রতি সার্চে Google সর্বোচ্চ **120টি** লিস্টিং দেয়।
  - **Google Places API (Official · API key):** Google-এর অফিসিয়াল Places API (New) ব্যবহার করে; একটানা ৬০টির বেশি ফলাফলের জন্য এলাকাকে চার ভাগে ভাগ করে (adaptive area splitting) আরও লিস্টিং আনে (সর্বোচ্চ ৬০০)।
- **Website enrichment:** ওয়েবসাইটের পাবলিক হোমপেজ + Contact/About পেজ পড়ে ইমেইল (mailto, প্লেইন টেক্সট, Cloudflare-encoded, `info [at] domain [dot] com` স্টাইল), লোগো, মেটা/JSON-LD ডেসক্রিপশন এবং Facebook, Instagram, LinkedIn, X, YouTube, TikTok লিংক বের করে।
- **Excel export:** স্টাইল করা `Leads` শিট — ফ্রোজেন হেডার, অটো-ফিল্টার, ক্লিকেবল লিংক, কোম্পানির লোগো ইমেজ এমবেড, রেটিং/রিভিউ ফরম্যাটিং; সাথে `Summary` শিট। লোগো ডাউনলোড না হলে ক্লিকেবল "View logo" লিংক থাকে। **CSV** এক্সপোর্টও আছে (UTF-8 BOM, বাংলা/ইউনিকোড সাপোর্ট)।
- **একাধিক সার্চ একসাথে:** নতুন সার্চ করলে আগের লিস্টের সাথে যোগ হয় এবং ডুপ্লিকেট বাদ যায় (Place ID / নাম+ফোন+ঠিকানা ধরে)। তাই একই ক্যাটাগরির বিভিন্ন এলাকা সার্চ করে বড় লিস্ট বানানো যায়।
- **টেবিলের ভেতরে:** ফিল্টার (Has email / Has website / No website / Has phone), টেক্সট সার্চ, রো সিলেক্ট করে শুধু সিলেক্টেড লিড এক্সপোর্ট, পেজিনেশন, রো ডিলিট, ব্রোকেন লোগোর জন্য মনোগ্রাম ফলব্যাক। ফুটারের **Rows per page** দিয়ে 25 / 50 / 100 / **All** — সব লিড এক পেজে দেখতে `All` বেছে নিন।
- **Laravel Lead Manager sync (ঐচ্ছিক):** আপনার Laravel Lead Manager অ্যাপে ইমপোর্ট বা ম্যানেজ করা সব লিড এক্সটেনশনের Results লিস্টে লোকাল লিডগুলোর সাথে একসাথে দেখানো যায় (v1.1.0+)। বিস্তারিত নিচে।
- **লিড সিলেক্ট করে ইমেইল পাঠানো:** Results-এ টিক করা লিডগুলোর প্রত্যেককে আলাদা ইমেইল পাঠান — Gmail/Outlook/cPanel SMTP (Laravel Lead Manager হয়ে) অথবা Resend / Brevo / SendGrid API key দিয়ে সরাসরি। টেমপ্লেট প্লেসহোল্ডার (`{name}`, `{website}`, `{phone}`…), টেস্ট ইমেইল, প্রতি-লিড সফল/ব্যর্থ স্ট্যাটাস ও ব্যর্থ ইমেইল রিট্রাই আছে। বিস্তারিত নিচে।
- **অটো-সেভ:** লিড ও সেটিংস আপনার ব্রাউজারের `chrome.storage.local`-এ থাকে; অ্যাপ ট্যাব রিলোড/বন্ধ করলেও লিস্ট থাকে।
- **ডার্ক মোড (v1.2.0+):** ড্যাশবোর্ড এখন ডিফল্টভাবে ডার্ক থিমে চলে; উপরের ডানদিকে সূর্য/চাঁদ আইকনে ক্লিক করে লাইট মোডে ফেরা যায়। পছন্দ ব্রাউজারে সেভ থাকে।

---

## ইনস্টল করার নিয়ম (Load Unpacked)

এই প্রজেক্টে `extension/` ফোল্ডারটি **তৈরি ও পরীক্ষিত অবস্থায় আছে** — সরাসরি লোড করলেই চলবে।

1. Chrome খুলুন → অ্যাড্রেস বারে `chrome://extensions` লিখুন।
2. উপরের ডানদিকে **Developer mode** চালু করুন।
3. **Load unpacked** ক্লিক করুন → এই প্রজেক্টের `extension` ফোল্ডারটি সিলেক্ট করুন (যেমন `D:\Client Project\extension`)।
4. টুলবারে **MapLead** আইকন পিন করুন এবং ক্লিক করুন — ড্যাশবোর্ড ট্যাব খুলবে।
5. প্রথমবার করতে চাইলে `MapLead — Google Maps Lead Extractor` এর পাশে পিন আইকনে ক্লিক করে টুলবারে রাখুন।

> কোড পরিবর্তন করলে `npm install` (একবার) তারপর `npm run build` চালিয়ে `extension/` ফোল্ডার আবার তৈরি করুন, এরপর `chrome://extensions`-এ MapLead-এর **Reload** বাটনে ক্লিক করুন।
>
> `maplead-extension.zip` ফাইলটিও তৈরি করা আছে — শেয়ার করা বা Chrome Web Store-এ আপলোডের জন্য ব্যবহার করতে পারেন (সরাসরি লোড করতে হলে অবশ্যই আনজিপ করে `extension/` ফোল্ডারটি Load unpacked করতে হবে)।

**প্রয়োজন:** Chrome 114 বা নতুন (Windows/Mac/Linux)। ইন্টারনেট কানেকশন দরকার (Google Maps, ব্যবসার ওয়েবসাইট ও Google API-এর জন্য)।

---

## ব্যবহারের নিয়ম

### ১. সার্চ ফর্ম

| ফিল্ড | কী দিবেন |
|---|---|
| **Category or business type** | কী খুঁজছেন — যেমন `restaurants`, `coffee shops`, `real estate agencies`, `dental clinics`, `clothing stores` |
| **Location** | কোথায় — যেমন `Dhanmondi, Dhaka`, `Gulshan 2, Dhaka`, `Chattogram`। যত নির্দিষ্ট, ফলাফল তত ভালো |
| **Data source** | `Google Maps` (ফ্রি, কোনো key লাগে না) অথবা `Google Places API` (নিজের API key লাগে) |
| **Maximum results** | Maps-এ সর্বোচ্চ ১২০; Places-এ সর্বোচ্চ ৬০০ |
| **Also fetch from business websites** | `Emails`, `Logos`, `Descriptions` — যেটা চান টিক দিন। ওয়েবসাইট ফেচ হলে সোশ্যাল লিংকগুলো এমনিতেই নেওয়া হয় |
| **Close the Maps tab automatically** | Maps মোডে কাজ শেষ হলে Maps ট্যাব নিজে থেকেই বন্ধ হবে (বন্ধ না রাখতে চাইলে টিক তুলে দিন) |

উপরের উদাহরণ চিপগুলোতে ক্লিক করলে ফর্ম পূরণ হয়ে যাবে। `Ctrl + Enter` চাপলেও সার্চ শুরু হয়।

### ২. Collect চলাকালে

- **Maps মোডে** একটি নতুন ট্যাবে Google Maps খুলবে এবং ডান-নিচে একটি **MapLead প্রোগ্রেস ওভারলে** দেখাবে (Cancel বাটনসহ)। প্রতিটি লিস্টিংয়ের ভেতরে ঢুকে ফোন, ওয়েবসাইট, ঠিকানা, রেটিং, রিভিউ ও ডেসক্রিপশন পড়া হয়।
- **Maps ট্যাবটি সামনে রেখে কাজ চলতে দিন।** অন্য ট্যাবে গেলে না গেলেও কাজ চলবে, তবে Chrome ব্যাকগ্রাউন্ড ট্যাবের টাইমার ধীর করতে পারে — তাই দ্রুততম ফলাফলের জন্য Maps ট্যাবটি সামনে খোলা রাখুন। কাজ শেষ হলে ড্যাশবোর্ড নিজে থেকেই সামনে চলে আসবে এবং Maps ট্যাব বন্ধ হয়ে যাবে।
- এই সময় ড্যাশবোর্ডের প্রোগ্রেস কার্ডে `Stop` বাটন থাকে; চাইলে থামিয়ে দিতে পারেন — এখন পর্যন্ত পাওয়া লিডগুলো থেকে যাবে।
- লিস্টিংয়ের বিস্তারিত তথ্য পড়া শেষ হলে **Enrichment** শুরু হয়: যেসব ব্যবসার ওয়েবসাইট আছে (এবং আগে চেক করা হয়নি) সেগুলোর হোমপেজ + Contact/About পেজ থেকে ইমেইল, লোগো, ডেসক্রিপশন ও সোশ্যাল লিংক আনা হয়। `Stop` চাপলে partial ফলাফল রেখে দেওয়া হয়।
- **Google consent বা captcha** এলে Maps ট্যাবে সেটি সম্পন্ন করুন, এরপর ওভারলের **Open MapLead** বাটনে ক্লিক করে ড্যাশবোর্ডে ফিরে আবার Collect চাপুন। পুরোনো আটকে থাকা Maps ট্যাব পরের সার্চ শুরু হলে নিজে থেকেই বন্ধ হয়ে যাবে।

### ৩. Results ও Export

- উপরে **Stats কার্ড**: Total leads, Phone numbers, Emails found, Websites, Logos found, Descriptions।
- **ফিল্টার ট্যাব** ও **টেবিল সার্চ** দিয়ে লিড খুঁজুন। টেবিলে প্রতিটি রো-তে কোম্পানির লোগো/মনোগ্রাম, নাম, ক্যাটাগরি, ফোন, ইমেইল, ওয়েবসাইট (বা "No website" ব্যাজ), ঠিকানা, রেটিং ও রিভিউ, কোম্পানির বর্ণনা এবং Google Maps লিংক থাকে।
- রো সিলেক্ট করলে **Export selected** হয়ে যায় (শুধু সিলেক্টেড লিড); কিছু সিলেক্ট না থাকলে বর্তমান ফিল্টারে যত লিড আছে সবগুলোই এক্সপোর্ট হয়। **Export Excel** বাটনে কতগুলো লিড যাবে তা সংখ্যায় দেখা যায়।
- রো সিলেক্ট করে **Send email** চাপলে সিলেক্টেড লিডগুলোর ইমেইল পাঠানোর কম্পোজ ডায়ালগ খোলে (ব্যাজে দেখায় কতজনের বৈধ ইমেইল আছে)। আগে নিচের **ইমেইল সেটআপ** অংশে আপনার মেইল অ্যাকাউন্ট সেট করে নিন।
- **Excel ফাইলে যা থাকে** (`Leads` শিট):

  `#`, `Company Name`, `Category`, `Phone`, `Email(s)`, `Has Website`, `Website`, `Logo` (এমবেড করা ইমেজ), `Description`, `Address`, `Rating`, `Reviews`, `Google Maps`, `Social Profiles`, `Business Status`, `Latitude`, `Longitude`, `Place ID`, `Source`, `Searched Category`, `Searched Location`, `Collected At`, `Logo URL`

  দ্বিতীয় শিট **Summary**-তে মোট লিড, ফোন/ওয়েবসাইট/ইমেইল/লোগো/ডেসক্রিপশন কভারেজ এবং কোন কোন সার্চ থেকে লিড এসেছে তার হিসাব থাকে।
- **CSV** বাটনে একই কলামের (লোগো ইমেজ ছাড়া, Logo URL সহ) UTF-8 CSV নামে।
- ডাউনলোড হওয়া ফাইল সাধারণত আপনার ব্রাউজারের **Downloads** ফোল্ডারে থাকে (Chrome-এ "Ask where to save" চালু থাকলে জায়গা জিজ্ঞেস করতে পারে)।
- **Clear** চাপলে কনফার্ম করার পর সব লিড মুছে যায়; **Remove (ট্র্যাশ)** আইকনে একটি রো মুছে যায়। কাজ চলাকালে Clear/Export/Remove নিষ্ক্রিয় থাকে।

---

## Google Places API মোড সেটআপ (ঐচ্ছিক)

Places মোড ব্যবহার করতে নিজের Google Cloud API key লাগবে। Google এই API-এর ব্যবহার অনুযায়ী বিল করতে পারে — দাম ও ফ্রি কোটা Google-এর নিয়ম অনুযায়ী বদলায়, তাই নিজের বিলিং/কোটা সীমা খেয়াল রাখুন।

1. [Google Cloud Console](https://console.cloud.google.com/) এ একটি প্রজেক্ট খুলুন এবং **Billing** চালু করুন।
2. **APIs & Services → Library**-তে গিয়ে দুটি API চালু করুন:
   - **Places API (New)** — বাধ্যতামূলক
   - **Geocoding API** — প্রস্তাবিত (এটি ছাড়া Nominatim দিয়ে এরিয়া স্প্লিটের চেষ্টা হয়, না হলে সাধারণ সার্চ হয়)
3. **APIs & Services → Credentials → Create credentials → API key** থেকে কী তৈরি করুন।
4. কী-এর **API restrictions**-এ শুধু `Places API (New)` ও `Geocoding API` অনুমোদন করুন এবং **Quota/Budget alert** সেট করুন। HTTP referrer restriction দিলে extension থেকে করা রিকোয়েস্ট আটকে যেতে পারে — তখন কী কাজ না করলে restriction শিথিল করতে হবে।
5. MapLead ড্যাশবোর্ডে **Google Places API** সিলেক্ট করুন → **Google API key** ফিল্ডে কী পেস্ট করুন → Collect চাপুন।

**Places মোড কীভাবে কাজ করে:** প্রথমে লোকেশনটি Geocoding API (ব্যর্থ হলে OpenStreetMap Nominatim) দিয়ে একটি এরিয়া বক্সে রূপান্তর করা হয়। এরপর Places API (New)-এর `places:searchText` এন্ডপয়েন্টে প্রতি পেজে ২০টি করে (সর্বোচ্চ ৩ পেজ = ৬০টি) ফলাফল আনা হয়। কোনো এলাকার ফলাফল ৬০-এ ঠেকে গেলে সেটিকে ৪ ভাগে ভাগ করে আরও ফলাফল আনা হয় (splitting depth ২ পর্যন্ত), এবং সব ফলাফল Place ID দিয়ে ডুপ্লিকেটমুক্ত করা হয়।

> **খরচের সতর্কতা:** এই মোডে `displayName`, `formattedAddress`, `websiteUri`, `rating`, `editorialSummary` ইত্যাদি ফিল্ড চাওয়া হয়, যা Google-এর Text Search Pro / Enterprise / Enterprise+Atmosphere SKU-তে পড়তে পারে। এরিয়া স্প্লিটিং করলে অতিরিক্ত রিকোয়েস্ট হয়। প্রথমে ছোট `Maximum results` (যেমন ২০–৬০) দিয়ে পরীক্ষা করুন এবং Google Cloud-এ বাজেট অ্যালার্ট দিন।
>
> Places মোডে API key ব্রাউজারের `chrome.storage.local`-এ সাধারণ টেক্সট হিসেবে থাকে — এটি আপনার নিজের ব্রাউজারের জন্য, কোনো সার্ভারে পাঠানো হয় না। বিশ্বাসযোগ্য নয় এমন কম্পিউটারে কী সেভ করবেন না।

---

## Laravel Lead Manager sync (ঐচ্ছিক)

এই প্রজেক্টের পাশের `lead-manager/` ফোল্ডারে থাকা Laravel অ্যাপে এক্সটেনশনের Excel ইমপোর্ট করে লিড ম্যানেজ করা যায়। সেই অ্যাপের সব লিড এক্সটেনশনের **Results** লিস্টে লোকাল লিডগুলোর সাথে একসাথে দেখাতে:

1. Laravel অ্যাপ চালু করুন (`cd lead-manager && php artisan serve`) এবং সেটির **Extension Sync** পেজ খুলুন।
2. সেখান থেকে **Lead Manager URL** ও **Sync token** কপি করুন।
3. MapLead ড্যাশবোর্ডের **Laravel Lead Manager → Show all leads together** কার্ডে দুটি মান বসিয়ে **Sync leads** চাপুন।
4. এরপর ড্যাশবোর্ড খুললেই অটো-সিঙ্ক হবে। সার্ভারের সব লিড Results লিস্টে লোকাল লিডের সাথে ডুপ্লিকেট ছাড়া যোগ হবে (মিল Place ID বা নাম + ফোন + ঠিকানা ধরে)। **Rows per page → All** দিলে সব লিড এক পেজে দেখা যাবে এবং একসাথে Excel/CSV এক্সপোর্ট করা যাবে।

সিঙ্কটি **read-only** — এক্সটেনশনে কোনো লিড মুছলে বা বদলালে Laravel অ্যাপের ডেটা বদলায় না (লোকালি মুছে ফেলা synced লিড পরের সিঙ্কে আবার আসবে)। Laravel অ্যাপে যোগ, ইমপোর্ট, এডিট, ট্যাগ বা স্ট্যাটাস বদল করা লিড পরের সিঙ্কেই এক্সটেনশনে চলে আসে। টোকেন Laravel-এর `.env`-এর `MAPLEAD_SYNC_TOKEN`-এ থাকে; সেটি খালি রাখলে সিঙ্ক API ও ইমেইল রিলে — দুটোই বন্ধ থাকে।

একই Lead Manager URL ও টোকেন দিয়ে এক্সটেনশন ইমেইলও পাঠাতে পারে — Laravel অ্যাপের `POST /api/mail/send` এন্ডপয়েন্টে। বিস্তারিত পরের অংশে। (এই সুবিধা পেতে `lead-manager/` ফোল্ডারের আপডেটেড কোড ব্যবহার করুন।)

---

## ইমেইল সেটআপ ও পাঠানো (Email outreach)

ড্যাশবোর্ডের **Set up email sending** কার্ডে একবার ইমেইল অ্যাকাউন্ট কনফিগার করলে Results-এ টিক করা লিডগুলোর প্রত্যেককে আলাদা ইমেইল পাঠানো যায়।

### ১. ইমেইল পাঠানোর উপায় বাছুন

| Sending method | কী লাগবে | ইমেইল যায় কোথা দিয়ে |
|---|---|---|
| **SMTP via Lead Manager** (ডিফল্ট) | Laravel Lead Manager URL + Sync token (উপরের সিঙ্ক কার্ডে) এবং একটি SMTP অ্যাকাউন্ট (Gmail/Outlook/cPanel ইত্যাদি) | আপনার Laravel অ্যাপের `/api/mail/send` এন্ডপয়েন্ট হয়ে |
| **Resend API** | Resend API key + Resend-এ ভেরিফাই করা ডোমেইনের sender email | ব্রাউজার থেকে সরাসরি `api.resend.com` |
| **Brevo API** | Brevo API key + Brevo-তে ভেরিফাই করা sender email | ব্রাউজার থেকে সরাসরি `api.brevo.com` |
| **SendGrid API** | SendGrid API key (Mail Send permission) + verified sender | ব্রাউজার থেকে সরাসরি `api.sendgrid.com` |

**SMTP via Lead Manager চালু করার ধাপ:**

1. `lead-manager` অ্যাপ চালু করুন (`cd lead-manager && php artisan serve`) এবং **Extension Sync** পেজ থেকে URL ও token নিয়ে উপরের **Laravel Lead Manager** কার্ডে বসান (সিঙ্ক আগে থেকেই সেট থাকলে নতুন কিছু লাগবে না)।
2. Email settings কার্ডে **Sending method** = `SMTP via Lead Manager` রাখুন। **Sender name**, **Sender email (From)** ও ইচ্ছে হলে **Reply-to email** দিন।
3. **SMTP server** অংশে মেইল অ্যাকাউন্টের host, port, security, username ও password/app password দিন। উদাহরণ:
   - **Gmail:** host `smtp.gmail.com`, port `587`, security `TLS` (অথবা port `465`, security `SSL`), username আপনার Gmail ঠিকানা, password একটি **Google App Password** — সাধারণ Gmail পাসওয়ার্ড নয়। Google Account → Security → 2-Step Verification চালু করে App passwords তৈরি করুন।
   - **Outlook / Microsoft 365:** host `smtp.office365.com`, port `587`, security `TLS`।
   - **cPanel / নিজের হোস্টিং:** `mail.yourdomain.com`, port `465` + `SSL` (বা `587` + `TLS`)।
4. **SMTP host খালি রাখলে** ইমেইল আপনার Laravel অ্যাপের `.env`-এর নিজস্ব মেইল সেটিংস (`MAIL_MAILER`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD` ইত্যাদি) দিয়ে যায়। আগে থেকেই Laravel মেইল কনফিগার করা থাকলে এক্সটেনশনে SMTP তথ্য দেওয়ার দরকার নেই; `.env`-এ `MAIL_MAILER=smtp` (বা `log` নয়) আছে কি না দেখে `php artisan config:clear` চালান।
5. **Resend / Brevo / SendGrid** ব্যবহার করতে Laravel সার্ভার বা সিঙ্ক কার্ড লাগে না — শুধু API key ও ভেরিফাইড sender email দিন। SendGrid-এ API key-এর Mail Send permission আছে কি না নিশ্চিত করুন।

> Lead Manager URL/token না থাকলে বা দরকারি তথ্য অসম্পূর্ণ থাকলে কার্ডের স্টেটাস **Needs setup** দেখাবে এবং compose ডায়ালগে **Open email settings** বাটন দেখাবে।

### ২. টেস্ট ইমেইল ও টেমপ্লেট

- **Send a test email** অংশে নিজের ইমেইল লিখে **Send test** চাপলে সেটআপ ঠিক আছে কি না যাচাই করতে একটি টেস্ট ইমেইল পাঠানো হয়।
- **Default subject** ও **Default message** একবার লিখে রাখলে প্রতিবার কম্পোজ করার সময় সেগুলো আগে থেকে বসে থাকে; ডায়ালগে সেটি শুধু ওই পাঠানোর জন্য বদলানো যায়। কার্ডের ফিল্ডে বদল করলে সেটিই নতুন ডিফল্ট হিসেবে সেভ হয়। সব সেটিংস অটো-সেভ হয়।
- টেমপ্লেটে ব্যবহারযোগ্য প্লেসহোল্ডার — প্রতিটি লিডের জন্য আলাদাভাবে বদলে যায়:

| প্লেসহোল্ডার | কী বসে |
|---|---|
| `{name}` | ব্যবসার নাম |
| `{category}` | ক্যাটাগরি |
| `{website}` | ওয়েবসাইট URL |
| `{phone}` | ফোন নম্বর |
| `{address}` | ঠিকানা |
| `{email}` | লিডের প্রাইমারি (প্রথম বৈধ) ইমেইল |

অজানা প্লেসহোল্ডার যেমন আছে তেমনই থাকে। `{company}`-ও `{name}`-এর সমার্থক হিসেবে কাজ করে।

### ৩. সিলেক্ট করা লিডকে ইমেইল পাঠানো

1. Results টেবিলে এক বা একাধিক লিডের চেকবক্স টিক করুন। যেসব সিলেক্টেড লিডের বৈধ ইমেইল আছে সেগুলোর সংখ্যা **Send email** বাটনের ব্যাজে দেখাবে; ইমেইল নেই এমন লিড বাদ পড়বে।
2. **Send email** ক্লিক করলে কম্পোজ ডায়ালগ খুলবে। বিষয় ও বার্তা এডিট করুন; ডানদিকে রেসিপিয়েন্ট তালিকা ও মোট সংখ্যা দেখা যাবে (কতজন ইমেইল ছাড়া বাদ পড়ছে তাও লেখা থাকবে)।
3. **Send emails** চাপলে প্রতিটি লিডকে আলাদা করে (একজনের ইমেইল অন্যকে দেখা যায় না) একটার পর একটা পাঠানো হয়। মাঝপথে **Stop sending** চাপলে চলমান ইমেইলটি শেষ হয়ে তারপর থামবে।
4. তালিকায় প্রতি লিডের অবস্থা দেখাবে — `Queued`, `Sending…`, `Sent`, `Failed` (ব্যর্থতার কারণসহ)। শেষে কোনো ইমেইল ব্যর্থ হলে বা থামিয়ে দিলে **Retry failed** / **Send remaining** দিয়ে শুধু বাকিগুলো আবার পাঠানো যায়; আগে সফল হওয়া ইমেইল আবার যায় না।
5. ইমেইলগুলো প্লেইন টেক্সট হিসেবে যায় (কোনো HTML/অ্যাটাচমেন্ট নেই) এবং প্রতিটির মাঝে অল্প বিরতি (২৫০ms) থাকে। অনেকগুলো লিড একসাথে পাঠাতে সময় লাগতে পারে; ফ্রি মেইল সার্ভিসের দৈনিক সীমা ও অ্যান্টি-স্প্যাম নিয়ম খেয়াল রাখুন।

---

## ডেটা কোথা থেকে আসে

| Excel কলাম | সোর্স | নোট |
|---|---|---|
| Company Name, Category | Google Maps listing / Places `displayName`, `primaryTypeDisplayName` | |
| Phone | Maps listing phone / Places `nationalPhoneNumber` | Places-এ ন্যাশনাল না থাকলে international নম্বর |
| Has Website, Website | Maps listing-এর website লিংক / Places `websiteUri` | "No website" মানে ওই লিস্টিংয়ে ওয়েবসাইট দেওয়া নেই — ব্যবসার নিজস্ব সাইট আছে কি নেই তার নিশ্চিত প্রমাণ নয় |
| Email(s) | ব্যবসার ওয়েবসাইটের পাবলিক পেজ (হোমপেজ + Contact/About) | Google Maps কখনোই ইমেইল দেয় না; শুধু ওয়েবসাইটে প্রকাশ্যে থাকলে পাওয়া যায় |
| Logo | ওয়েবসাইটের JSON-LD `logo`, লোগো `<img>`, apple-touch-icon, favicon, og:image | না মিললে Google-এর favicon সার্ভিসের আসল সাইট আইকন ফলব্যাক হিসেবে বসে (কম রেজোলিউশনের হতে পারে); সেটিও না পাওয়া গেলে লোগো ফাঁকা থাকে |
| Description | Maps editorial summary (থাকলে); নাহলে ওয়েবসাইটের JSON-LD/মেটা ডেসক্রিপশন | Maps-এর বর্ণনা থাকলে সেটিই প্রাধান্য পায় |
| Address, Rating, Reviews, Business Status, Latitude/Longitude, Place ID | Google Maps / Places API | |
| Social Profiles | ওয়েবসাইটের লিংক + JSON-LD `sameAs` | শেয়ার-উইজেট লিংক বাদ দেওয়া হয় |
| Logo URL | চূড়ান্ত লোগো ইমেজের ঠিকানা | Excel-এ ইমেজ এমবেড ব্যর্থ হলে "View logo" লিংক হিসেবে থাকে |

**ইমেইল খোঁজার নিয়ম:** `mailto:` লিংক, পেজের টেক্সট/HTML-এর সাধারণ ইমেইল, Cloudflare-এ `data-cfemail` দিয়ে লুকানো ইমেইল, এবং `info [at] domain [dot] com` ধাঁচের লেখা — সবই পড়া হয়। `noreply@`, `careers@`, `jobs@`, `privacy@`, `example.com`, `logo@2x.png` ধাঁচের অকাজের/ভুল অ্যাড্রেস বাদ পড়ে। একই ডোমেইনের `info@`, `contact@`, `sales@` ধাঁচের ঠিকানা আগে রাখা হয়; সর্বোচ্চ ৫টি ইমেইল রাখা হয়।

---

## সীমাবদ্ধতা ও ট্রাবলশুটিং

| সমস্যা | কারণ ও সমাধান |
|---|---|
| ১২০টির বেশি লিড দরকার (Maps মোড) | Google Maps প্রতি সার্চে সর্বোচ্চ ১২০টি দেয়। `restaurants in Dhanmondi`-এর বদলে আশপাশের এলাকা আলাদা করে সার্চ করুন (যেমন `restaurants in Jigatola`, `restaurants in Kalabagan`) — ফলাফল একই লিস্টে যোগ ও ডুপ্লিকেটমুক্ত হবে। অথবা Places API মোড ব্যবহার করুন। |
| ইমেইল ফাঁকা | ওয়েবসাইট নেই, শুধু কন্টাক্ট ফর্ম আছে, ইমেইল ছবি/JavaScript দিয়ে লুকানো, অথবা সাইট বট ব্লক করছে। MapLead অনুমান করে ইমেইল বানায় না। |
| "Google Maps needs your attention" | Google consent/captcha দেখাচ্ছে। যে Maps ট্যাবটি খোলা আছে সেখানে consent/captcha সম্পন্ন করুন → ওভারলের **Open MapLead** → আবার Collect চাপুন। |
| "Google Maps tab was closed/interrupted" | কাজ চলাকালে Maps ট্যাব বন্ধ বা রিলোড হলে শেষ পর্যন্ত পাওয়া লিড থেকে যায়; আবার Collect চাপুন। |
| Places মোডে "Google rejected the API key" | কী ভুল, অথবা Places API (New) চালু নেই, অথবা HTTP referrer restriction ব্লক করছে। কী ও API restriction চেক করুন। |
| Places মোডে quota/billing error | Google Cloud বিলিং/কোটা চেক করুন; `Maximum results` কমিয়ে দেখুন। |
| লোগো দেখাচ্ছে না | ওয়েবসাইট ইমেজ হটলিংক ব্লক করতে পারে বা ডাউনলোড ব্যর্থ হয়েছে। UI-তে মনোগ্রাম অক্ষর দেখায়; Excel-এ "View logo" লিংক থাকে (Logo URL কলামে আসল ঠিকানা)। |
| কিছু লিস্টিং "listing card only" হয়ে আছে | ডিটেইল প্যানেল খুলতে ব্যর্থ হলে কার্ডে দৃশ্যমান তথ্য (নাম, ক্যাটাগরি, ঠিকানা, রেটিং) রাখা হয়; ফোন/ওয়েবসাইট ফাঁকা থাকতে পারে। |
| **Send email** বাটনে ক্লিক করা যায় না বা ০ দেখাচ্ছে | আগে রো টিক করুন; সিলেক্টেড লিডগুলোর কোনো বৈধ ইমেইল না থাকলে ব্যাজ ০ থাকবে। ওয়েবসাইট enrich করুন বা **Has email** ফিল্টার থেকে লিড বাছুন। |
| "Email sending is not ready yet" | Email settings কার্ডে দরকারি ঘর পূরণ করুন (Lead Manager URL/token, From email, SMTP বা API key)। ডায়ালগের **Open email settings** বাটনে ক্লিক করলে সরাসরি সঠিক ঘরে ফোকাস যাবে। |
| `Could not reach the Lead Manager server` | `lead-manager` অ্যাপ চালু আছে কি না এবং সিঙ্ক কার্ডের URL ঠিক আছে কি না দেখুন। অন্য ডিভাইস থেকে ব্যবহার করলে LAN IP/ডোমেইন দিন; HTTPS না হলে ব্রাউজার মিশ্র-কনটেন্ট ব্লক করতে পারে। |
| Gmail/Outlook SMTP auth failed | সাধারণ পাসওয়ার্ড কাজ করবে না — Gmail-এ 2-Step Verification চালু করে **App password** দিন। host/port/security মিলিয়ে দেখুন (Gmail: `smtp.gmail.com`, 587+TLS বা 465+SSL)। Sender email সাধারণত username-এর সঙ্গে একই হতে হবে। |
| Resend/Brevo/SendGrid 401/403 বা sender rejected | API key ভুল/মেয়াদোত্তীর্ণ নয় কি না দেখুন, API key-তে Mail Send permission আছে কি না দেখুন এবং sender email/ডোমেইন ওই সার্ভিসে ভেরিফাই করা আছে কি না নিশ্চিত করুন (Resend-এ ডোমেইন ভেরিফাই করা লাগে)। |
| কিছু ইমেইল Failed, বাকিগুলো Sent | প্রতিটি লিডের পাশে ব্যর্থতার কারণ লেখা থাকে; সমস্যা ঠিক করে ডায়ালগের **Retry failed** চাপলে শুধু ব্যর্থগুলো আবার যায়। |
| Extension কাজ করছে না | `chrome://extensions`-এ MapLead-এর error আছে কি না দেখুন, Reload করুন। `extension/` ফোল্ডারটি `npm run build` দিয়ে নতুন করে বানান। |

---

## প্রাইভেসি, পারমিশন ও দায়িত্বশীল ব্যবহার

- **সব ডেটা আপনার ব্রাউজারেই থাকে।** MapLead-এর কোনো নিজস্ব সার্ভার নেই; লিড, সেটিংস, Google API key এবং ইমেইল সেটিংস (Resend/Brevo/SendGrid API key বা SMTP username/password) আপনার ব্রাউজারের `chrome.storage.local`-এ প্লেইন টেক্সটে থাকে। ইমেইল পাঠানোর সময় শুধু আপনি বেছে নেওয়া সার্ভিস (Resend/Brevo/SendGrid) অথবা আপনার নিজের Laravel Lead Manager URL-এ রিকোয়েস্ট যায়; অন্য কোথাও যায় না। বিশ্বাসযোগ্য নয় এমন কম্পিউটারে কী/পাসওয়ার্ড সেভ করবেন না।
- **পারমিশনগুলোর কারণ:**
  - `storage` — লিড, সেটিংস ও ইমেইল কনফিগ লোকালি সেভ করা
  - `tabs`, `scripting` — Maps ট্যাব খোলা, সেখানে স্ক্রিপ্ট চালানো, কাজ শেষে ড্যাশবোর্ডে ফেরা ও Maps ট্যাব বন্ধ করা
  - `downloads` — Excel/CSV ফাইল সেভ করা
  - `host_permissions: <all_urls>` — যেকোনো ব্যবসার ওয়েবসাইট/লোগো ফেচ করা, Google Maps ও Google API-তে রিকোয়েস্ট করা, এবং ইমেইল পাঠানোর জন্য আপনার বাছাই করা API বা Lead Manager সার্ভারে রিকোয়েস্ট করা। এই কারণেই ইনস্টল করার সময় Chrome "Read and change your data on all websites" Warning দেখাতে পারে।
- **শুধু পাবলিক ডেটা:** লগইন-প্রোটেক্টেড পেজ, পেইড ডেটাবেস বা ব্যক্তিগত তথ্য অ্যাক্সেস করা হয় না। `robots.txt` ও ওয়েবসাইটের শর্ত মানা আপনার দায়িত্ব।
- **Google-এর শর্তাবলি:** Google Maps-এর পেজ স্বয়ংক্রিয়ভাবে পড়া (Maps মোড) Google Maps-এর Terms of Service-এর সাথে সাংঘর্ষিক হতে পারে। বাণিজ্যিক বা কমপ্লায়েন্স-সংবেদনশীল কাজে **অফিসিয়াল Places API মোড** ব্যবহার করুন। এই টুল ব্যবহারের ঝুঁকি ও শর্ত মানার দায়িত্ব ব্যবহারকারীর।
- **আউটরিচ:** প্রাপকদের ইমেইল/ফোনে যোগাযোগ করার আগে স্থানীয় অ্যান্টি-স্প্যাম, টেলিকম ও ডেটা-প্রাইভেসি আইন (যেমন বাংলাদেশে ডিজিটাল নিরাপত্তা/ডেটা প্রোটেকশন সংক্রান্ত প্রযোজ্য আইন) মেনে চলুন এবং অনুমতি/অপ্ট-আউট সম্মান করুন। সব তথ্য পাঠানোর আগে যাচাই করে নিন।

---

## ডেভেলপমেন্ট ও টেস্ট

```bash
npm install          # ডিপেন্ডেন্সি ইনস্টল (ExcelJS, esbuild, Playwright Core, linkedom)
npm run build        # src/ → extension/ (bundled app.js সহ লোড করার মতো এক্সটেনশন)
npm test             # ৬০টি ইউনিট টেস্ট (HTML extract, enrichment, Places API mock, XLSX/CSV, utils, Laravel sync, email)
npm run test:e2e     # লাইভ এন্ড-টু-এন্ড টেস্ট (আসল Chrome + Google Maps + ওয়েবসাইট + ডাউনলোড)
```

- **`npm run test:e2e` চালানোর আগে** অবশ্যই একটি **Chrome for Testing** বা Chromium-এর পথ `CHROME_PATH` দিতে হবে (সাধারণ ব্র্যান্ডেড Google Chrome `--load-extension` নেয় না):

  ```powershell
  # Windows PowerShell উদাহরণ
  $env:CHROME_PATH = "C:\path\to\chrome-win64\chrome.exe"
  npm run test:e2e
  ```

  E2E টেস্টটি আসল ইন্টারনেট ব্যবহার করে `coffee shops in Banani, Dhaka` সার্চ করে, লাইভ enrichment চালায়, Excel/CSV ডাউনলোড যাচাই করে (ExcelJS দিয়ে ফাইল আবার পড়ে), রিলোডের পর persistence ও Clear পরীক্ষা করে। নেটওয়ার্ক বা Google-এর ফলের উপর নির্ভরশীল হওয়ায় এটি `npm test`-এর অংশ নয়। স্ক্রিনশট ও ব্যর্থতার আর্টিফ্যাক্ট `%TEMP%\maplead-e2e-artifacts`-এ যায়।
- `npm test` অফলাইনে চলে; Places API, ভিন্ন ভিন্ন HTML ফিক্সচার, Cloudflare ইমেইল, Excel ইমেজ এমবেডিং ইত্যাদি মক/ফিক্সচার দিয়ে যাচাই করা হয়।

### ফোল্ডার স্ট্রাকচার

```
src/
  manifest.json          Manifest V3 (storage, tabs, downloads, scripting, <all_urls>)
  background.js          Service worker — ড্যাশবোর্ড ট্যাব খোলা/ফোকাস
  app.html / app.css     ড্যাশবোর্ড UI
  app.js                 ড্যাশবোর্ড কন্ট্রোলার (job lifecycle, UI, export)
  content-maps.js        Google Maps ট্যাবে ইনজেক্ট হওয়া স্ক্র্যাপার + প্রোগ্রেস ওভারলে
  lib/
    utils.js             লিড নরমালাইজেশন, ডুপ্লিকেট মার্জ, URL/ডোমেইন হেল্পার
    html-extract.js      ইমেইল, লোগো, ডেসক্রিপশন, সোশ্যাল, কন্টাক্ট লিংক এক্সট্র্যাকশন
    enrichment.js        ওয়েবসাইট ফেচ + enrichment অর্কেস্ট্রেশন (concurrency, abort)
    places-api.js        Places API (New) সার্চ + adaptive area splitting
    logo-embed.js        লোগো ডাউনলোড ও Excel-এ এমবেডের জন্য PNG রূপান্তর
    sync.js              Laravel Lead Manager থেকে read-only লিড সিঙ্ক
    email.js             ইমেইল টেমপ্লেট, কনফিগ যাচাই ও Resend/Brevo/SendGrid/Lead Manager relay
    xlsx-export.js       ExcelJS দিয়ে স্টাইলড .xlsx ও CSV তৈরি
  icons/                 অ্যাপ আইকন (SVG + PNG 16/32/48/128)
extension/               বিল্ড করা, লোড করার জন্য প্রস্তুত এক্সটেনশন
docs/dashboard.png       UI প্রিভিউ স্ক্রিনশট
scripts/build.mjs        esbuild + স্ট্যাটিক ফাইল কপি
tests/                   ইউনিট টেস্ট ও লাইভ E2E
```

**টেকনিক্যাল নোট:** Manifest V3-এ `app.js` (ExcelJS সহ) esbuild দিয়ে একটি মডিউল বান্ডলে প্যাক করা; `content-maps.js` আলাদা করে শুধু তখনই ইনজেক্ট হয় যখন আপনি Collect চাপেন, তাই সাধারণ ব্রাউজিংয়ে এটি কোনো সাইটে চলে না। Maps ট্যাবের সাথে ড্যাশবোর্ডের যোগাযোগ দীর্ঘস্থায়ী `chrome.tabs.connect` পোর্টে হয়; ড্যাশবোর্ড ট্যাব বন্ধ হলে পোর্ট ডিসকানেক্ট হয়ে স্ক্র্যাপিং থেমে যায়। Places API-এর ফলাফল রিয়েল API-এর বদলে মক ফেচ দিয়ে ইউনিট টেস্টে যাচাই করা হয়েছে; লাইভ Places টেস্টের জন্য আপনার নিজের বৈধ API key দরকার।

---

## লাইসেন্স

MIT — `LICENSE` ফাইল দেখুন। টুলটিতে ব্যবহৃত [ExcelJS](https://github.com/exceljs/exceljs) (MIT) বান্ডল করা আছে।
