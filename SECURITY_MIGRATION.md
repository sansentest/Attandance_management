# ការធ្វើបច្ចុប្បន្នភាពសុវត្ថិភាព Login (Firebase Authentication)

## អ្វីដែលបានផ្លាស់ប្តូរ

- **ពាក្យសម្ងាត់ត្រូវបានផ្ទៀងផ្ទាត់ដោយ Firebase Authentication** (នៅលើ server របស់ Google) ជំនួសឲ្យការប្រៀបធៀបនៅក្នុង browser។ Firestore លែងរក្សាទុកពាក្យសម្ងាត់ ឬ hash ទៀតហើយ។
- **បានលុប backdoor ទាំងអស់៖** `admin` / `admin123` និង `ark_admin` / `attendace_ark_56789$` ដែលធ្លាប់បង្កើតដោយស្វ័យប្រវត្តិ។
- **បានជួសជុល bug ដែលអាចយក hash ទៅវាយជាពាក្យសម្ងាត់** ហើយចូលប្រព័ន្ធបាន។
- **Firestore rules ថ្មី** ([firestore.rules](firestore.rules))៖ ត្រូវតែ login ទើបអាចអាន/សរសេរទិន្នន័យបាន។ ការគ្រប់គ្រងគណនី ថ្នាក់ មុខវិជ្ជា Telegram និង Backup អាចធ្វើបានតែ Admin ប៉ុណ្ណោះ។
- **Monitor/Teacher មិនអាចប្តូរ role, class ឬ status ខ្លួនឯងបានទេ** (Firestore rules បិទការកែទាំងនេះ)។
- ពេល Admin **កំណត់ពាក្យសម្ងាត់ថ្មី** ឱ្យអ្នកណាម្នាក់ ឧបករណ៍ដែលកំពុងចូលដោយពាក្យសម្ងាត់ចាស់នឹងលែងមានសិទ្ធិភ្លាមៗ។ ពេល **Inactive** ឬ **លុប** គណនី អ្នកនោះនឹងលែងមានសិទ្ធិភ្លាមៗដែរ។

## ជំហានដែលត្រូវធ្វើ (តាមលំដាប់)

### ១. បើក Email/Password នៅក្នុង Firebase Console (ត្រូវធ្វើមុនពេល deploy)

Firebase Console → **Authentication** → **Get started** → **Sign-in method** → **Email/Password** → Enable → Save។

> បើមិនបើកទេ គ្មាននរណាម្នាក់អាច login បានឡើយ (កម្មវិធីនឹងបង្ហាញសារថា "Firebase Authentication មិនទាន់បានបើក")។

### ២. ដាក់ rules បណ្តោះអាសន្ន រួច Deploy កម្មវិធីថ្មី

Rules ចាស់មិនអនុញ្ញាតឲ្យប្រើ collection ថ្មី `login_names` និង `auth_links` ទេ។ បើមិនដាក់ rules បណ្តោះអាសន្នទេ កម្មវិធីថ្មីនឹងបង្ហាញ "អ្នកមិនមានសិទ្ធិធ្វើសកម្មភាពនេះទេ" ពេល login។

1. Firebase Console → **Firestore Database** → **Rules** → copy ខ្លឹមសារទាំងអស់ពី [firestore.transition.rules](firestore.transition.rules) → paste → **Publish**។
2. Deploy៖

```
npm run deploy
```

Rules បណ្តោះអាសន្ននេះនៅតែបើកចំហដូច rules ចាស់ ដូច្នេះត្រូវប្តូរទៅ [firestore.rules](firestore.rules) ឲ្យបានឆាប់ (ជំហានទី ៥)។

### ៣. ឱ្យអ្នកប្រើម្នាក់ៗ login ម្តង

- នៅពេល login លើកដំបូងជាមួយ username/password ចាស់ គណនីនឹងត្រូវផ្ទេរទៅ Firebase Authentication ដោយស្វ័យប្រវត្តិ ហើយពាក្យសម្ងាត់ចាស់នឹងត្រូវលុបចេញពី Firestore។ អ្នកប្រើមិនចាំបាច់ធ្វើអ្វីបន្ថែមទេ។
- អ្នកដែលធ្លាប់ login រួចហើយ នឹងត្រូវ login ម្តងទៀត (តែម្តងប៉ុណ្ណោះ)។
- **Admin គួរ login មុនគេ** រួចប្តូរពាក្យសម្ងាត់ Admin ភ្លាម (Settings → Security)។ ពាក្យសម្ងាត់ default ចាស់ៗធ្លាប់នៅក្នុង code ដូច្នេះចាត់ទុកថាមានគេដឹងរួចហើយ។
- នៅទំព័រ **Users** គណនីណាដែលមិនទាន់ផ្ទេរ នឹងមានស្លាកពណ៌លឿង **"មិនទាន់ធ្វើបច្ចុប្បន្នភាពសុវត្ថិភាព"**។ បើអ្នកណាម្នាក់មិនអាច login បាន Admin អាចចុចកែគណនី ហើយកំណត់ពាក្យសម្ងាត់ថ្មីឱ្យគាត់។ គណនីនោះនឹងត្រូវផ្ទេរភ្លាម។

### ៤. គណនីសម្រាប់ GitHub Action (Telegram daily summary)

1. នៅទំព័រ Users បង្កើតគណនីថ្មីមួយ ឧ. username `summary_bot`, role **Monitor** (ជ្រើសថ្នាក់ណាមួយក៏បាន), ហើយដាក់ពាក្យសម្ងាត់វែងៗ។
2. GitHub repo → **Settings → Secrets and variables → Actions** → បន្ថែម secrets ពីរ៖
   - `SUMMARY_BOT_USERNAME` = `summary_bot`
   - `SUMMARY_BOT_PASSWORD` = ពាក្យសម្ងាត់ខាងលើ
3. ចុច Run workflow ម្តងដើម្បីសាកល្បង។ Log គួរបង្ហាញ `Signed in as "summary_bot"`។

### ៥. ដាក់ Firestore rules ថ្មី

នៅពេលដែលលែងមានស្លាកពណ៌លឿងនៅទំព័រ Users (ឬអ្នកដែលនៅសល់អាចរង់ចាំឱ្យ Admin កំណត់ពាក្យសម្ងាត់ថ្មីបាន)៖

Firebase Console → **Firestore Database** → **Rules** → copy ខ្លឹមសារទាំងអស់ពី [firestore.rules](firestore.rules) → paste → **Publish**។

បន្ទាប់ពី Publish សូមសាកល្បង៖ login ជា Admin ម្តង និងជា Monitor ម្តង ហើយសាកស្រង់វត្តមាន។ បើមានបញ្ហា អាច Publish rules ចាស់វិញបានពី tab **Rules history**។

> ចាប់ពីពេលនេះទៅ ការផ្ទេរគណនីដោយស្វ័យប្រវត្តិ (ជំហាន ៣) មិនដំណើរការទៀតទេ។ គណនីណាដែលមិនទាន់ផ្ទេរ ត្រូវឱ្យ Admin កំណត់ពាក្យសម្ងាត់ថ្មីឱ្យ។

### ៦. ការងារបន្ទាប់ (ណែនាំ)

- **Telegram bot tokens** ធ្លាប់អាចអានបានជាសាធារណៈ។ សូម revoke token ចាស់តាម @BotFather (`/revoke`) ហើយដាក់ token ថ្មីនៅក្នុង Settings → Telegram។
- **ពាក្យសម្ងាត់ (hash) ចាស់** ក៏ធ្លាប់អាចអានបានជាសាធារណៈដែរ។ គួរឱ្យអ្នកប្រើទាំងអស់ប្តូរពាក្យសម្ងាត់ថ្មីនៅពេលសមរម្យ។
- ពាក្យសម្ងាត់ default ចាស់ៗនៅតែមាននៅក្នុង git history។ ការលុបវាចេញពី code មិនធ្វើឱ្យវាបាត់ពី history ទេ ដូច្នេះការប្តូរពាក្យសម្ងាត់ (ជំហាន ៣) គឺជាដំណោះស្រាយ។

## Activity Log (តាមដានការចូលរបស់ Admin)

ទំព័រ **Activity Log** ប្រើ collection ថ្មី `activity_logs`។ បើមិន Publish rules ថ្មីទេ ការ login នៅតែដំណើរការធម្មតា ប៉ុន្តែគ្មានកំណត់ត្រាទេ ហើយទំព័រនេះនឹងប្រាប់ឱ្យ Publish rules។

Firebase Console → **Firestore Database** → **Rules** → copy ខ្លឹមសារទាំងអស់ពី file ដែលកំពុងប្រើ → paste → **Publish**៖

- បើកំពុងប្រើ rules បណ្តោះអាសន្ន (ជំហានទី ២)៖ [firestore.transition.rules](firestore.transition.rules)
- បើបានធ្វើជំហានទី ៥ រួចហើយ៖ [firestore.rules](firestore.rules)

មានតែ Admin ទេដែលអាចអាន និងលុបកំណត់ត្រាបាន ហើយគ្មាននរណាអាចកែវាបានទេ។ រាល់ពេលលុប កម្មវិធីទុកកំណត់ត្រាមួយថា Admin ណាបានលុបប៉ុន្មាន ហើយកំណត់ត្រានោះមិនអាចលុបពីក្នុងកម្មវិធីបានទេ។

## កំណត់សម្គាល់

- ពេលលុបគណនី អ្នកនោះលែងមានសិទ្ធិភ្លាម ប៉ុន្តែគណនីនៅក្នុងបញ្ជី Firebase **Authentication → Users** នៅតែមាន (browser មិនអាចលុបវាបានទេ)។ វាគ្មានសិទ្ធិអ្វីទៀតទេ។ បើចង់ អាចលុបវាដោយដៃនៅក្នុង Console។
- ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ (ច្បាប់របស់ Firebase)។
- Firebase កំណត់ការបង្កើតគណនីថ្មីប្រហែល ១០០ គណនីក្នុងមួយម៉ោងពី IP តែមួយ។ បើនាំចូល (Import) អ្នកប្រើច្រើនជាងនេះ ត្រូវបែងចែកជាច្រើនដង។
- Email ក្នុង Firebase Authentication (ឧ. `usr-001.x7k2…@attendace-ark.firebaseapp.com`) ត្រូវបានបង្កើតដោយស្វ័យប្រវត្តិ ហើយមិនត្រូវបានប្រើដើម្បីផ្ញើអ៊ីមែលទេ។ អ្នកប្រើនៅតែ login ដោយ username ដដែល។

## បើបាត់ Admin ទាំងអស់ (សង្គ្រោះដោយដៃ)

កម្មវិធីលែងបង្កើត Admin default ដោយស្វ័យប្រវត្តិទៀតហើយ។ វាមិនឲ្យលុប ផ្អាក ឬដក Admin សកម្មចុងក្រោយ ហើយក៏មិនឲ្យ Admin លុបគណនីខ្លួនឯងដែរ។ ប៉ុន្តែ បើ Admin ត្រូវបានលុបនៅក្នុង Firebase Console ដោយផ្ទាល់ ម្ចាស់ Project អាចបង្កើតឡើងវិញបាន (Console មិនជាប់ rules ទេ)៖

1. **Authentication → Users → Add user**៖ ដាក់ email មួយ (ឧ. `admin.recovery@attendace-ark.firebaseapp.com`) និងពាក្យសម្ងាត់ ≥ ៦ តួ។ Copy **User UID**។
2. **Firestore → `users`** → បង្កើត document id `USR-ADMIN`៖
   `username` = `admin_new`, `name`, `role` = `admin`, `class` = `ALL`, `status` = `active`, `authUid` = UID ខាងលើ, `authEmail` = email ខាងលើ។
3. **Firestore → `auth_links`** → document id = UID → `userId` = `USR-ADMIN`។
4. **Firestore → `login_names`** → document id = `admin_new` → `userId` = `USR-ADMIN`, `email` = email ខាងលើ។
5. Login ដោយ `admin_new` និងពាក្យសម្ងាត់នោះ។
