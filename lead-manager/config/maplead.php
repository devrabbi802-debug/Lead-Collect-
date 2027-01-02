<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Default admin account
    |--------------------------------------------------------------------------
    |
    | Used by DatabaseSeeder to create the first login for the lead manager.
    | Change these values before seeding (or update the password afterwards).
    |
    */

    'admin' => [
        'name' => env('MAPLEAD_ADMIN_NAME', 'MapLead Admin'),
        'email' => env('MAPLEAD_ADMIN_EMAIL', 'admin@maplead.test'),
        'password' => env('MAPLEAD_ADMIN_PASSWORD', 'password'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Extension sync token
    |--------------------------------------------------------------------------
    |
    | The Chrome extension sends this token as a Bearer token when it reads
    | leads from /api/leads or relays email through /api/mail/send. Leave it
    | empty to disable both extension API endpoints.
    |
    */

    'sync' => [
        'token' => env('MAPLEAD_SYNC_TOKEN', ''),
    ],

    /*
    |--------------------------------------------------------------------------
    | WhatsApp click-to-chat
    |--------------------------------------------------------------------------
    |
    | Clicking a phone number opens WhatsApp with this prefilled message.
    | Local numbers starting with 0 (e.g. 01711…) get the default country code.
    | Message placeholders: {name}, {category}, {location}.
    | Set the message to an empty string to open WhatsApp without any text.
    |
    | target:
    |   web    (default) official WhatsApp Web link (web.whatsapp.com/send) — avoids
    |          wa.me handing off to a "WhatsApp Beta" app registered on Windows
    |   app    whatsapp://send?phone=… (opens the installed desktop app)
    |   wa_me  https://wa.me/… (WhatsApp's own app/web redirect)
    |
    */

    'whatsapp' => [
        'country_code' => env('MAPLEAD_WHATSAPP_COUNTRY_CODE', '880'),
        'message' => env('MAPLEAD_WHATSAPP_MESSAGE', 'Hello {name}, I came across your business on Google Maps and would like to know more about your services.'),
        'target' => env('MAPLEAD_WHATSAPP_TARGET', 'web'),
    ],

];
