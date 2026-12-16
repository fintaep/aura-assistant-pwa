package com.aura.assistant

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.ContactsContract
import android.provider.Settings
import android.telephony.SmsManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.speech.tts.TextToSpeech
import androidx.core.content.ContextCompat
import org.json.JSONArray
import java.lang.ref.WeakReference

class MainActivity : Activity() {
    private lateinit var web: WebView
    private val bridge by lazy { AuraBridge(this) }
    private var pendingCall: String? = null
    private var pendingSms: Pair<String, String>? = null

    companion object {
        private const val PAGE_URL = "https://appassets.androidplatform.net/index.html"
        private const val REQUEST_LISTEN = 401
        private const val REQUEST_CONTACTS = 402
        private const val REQUEST_OVERLAY = 403
        private const val REQUEST_CALL = 404
        private const val REQUEST_SMS = 405
        private const val REQUEST_DICTATION = 406
        private const val REQUEST_REMINDERS = 407
        @Volatile var current: WeakReference<MainActivity>? = null

        fun deliverVoiceResult(transcript: String, response: String) {
            current?.get()?.runOnUiThread {
                val activity = current?.get() ?: return@runOnUiThread
                val js = "window.auraNativeReply&&window.auraNativeReply(${org.json.JSONObject.quote(transcript)},${org.json.JSONObject.quote(response)});"
                activity.web.evaluateJavascript(js, null)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        current = WeakReference(this)
        window.statusBarColor = android.graphics.Color.rgb(10, 9, 17)
        window.navigationBarColor = android.graphics.Color.rgb(10, 9, 17)
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                @Suppress("OVERRIDE_DEPRECATION")
                override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                    if (url.substringBefore('#') == PAGE_URL) return false
                    val uri = Uri.parse(url)
                    if (uri.scheme == "https" && uri.host == "github.com") {
                        runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
                    }
                    return true
                }
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                    val uri = request.url
                    if (uri.scheme != "https" || uri.authority != "appassets.androidplatform.net") {
                        return if (!request.isForMainFrame && uri.host == "oai.endpoints.kepler.ai.cloud.ovh.net" &&
                            uri.scheme == "https") null else missing()
                    }
                    val name = uri.lastPathSegment ?: return missing()
                    if (uri.path != "/$name" || !name.matches(Regex("[a-z0-9-]+[.][a-z]+"))) return missing()
                    val type = when (name.substringAfterLast('.')) {
                        "html" -> if (name == "index.html") "text/html" else return missing()
                        "js" -> "text/javascript"
                        "css" -> "text/css"
                        "svg" -> "image/svg+xml"
                        "webmanifest" -> "application/manifest+json"
                        else -> return missing()
                    }
                    return try {
                        WebResourceResponse(type, "UTF-8", assets.open(name)).apply {
                            responseHeaders = mapOf("Cache-Control" to "no-store",
                                "Content-Security-Policy" to "frame-src 'none'; object-src 'none'; base-uri 'none'; script-src 'self' 'unsafe-inline'")
                        }
                    } catch (_: java.io.IOException) { missing() }
                }
                private fun missing() = WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
            }
            webChromeClient = WebChromeClient()
            addJavascriptInterface(bridge, "AuraNative")
        }
        setContentView(web)
        web.loadUrl(PAGE_URL)
    }

    override fun onStop() {
        val active = dictation
        dictation = null
        active?.destroy()
        if (active != null) dictationEvent("end")
        super.onStop()
    }

    override fun onDestroy() {
        dictation?.destroy()
        dictation = null
        voice?.shutdown()
        voice = null
        if (current?.get() === this) current = null
        web.removeJavascriptInterface("AuraNative")
        web.destroy()
        super.onDestroy()
    }

    @Deprecated("Use the browser back gesture")
    override fun onBackPressed() {
        if (::web.isInitialized && web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    private fun beginListeningSetup() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_LISTEN)
            return
        }
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_LISTEN)
            return
        }
        if (!Settings.canDrawOverlays(this)) {
            startActivityForResult(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")), REQUEST_OVERLAY)
            return
        }
        ContextCompat.startForegroundService(this, Intent(this, AuraVoiceService::class.java).setAction(AuraVoiceService.ACTION_START))
    }

    private fun requestContacts() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED) {
            toastToPage("KAIROZ can now use your phone contacts.")
        } else requestPermissions(arrayOf(Manifest.permission.READ_CONTACTS), REQUEST_CONTACTS)
    }

    private fun toastToPage(message: String) {
        web.post { web.evaluateJavascript("window.auraNativeToast&&window.auraNativeToast(${org.json.JSONObject.quote(message)});", null) }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        when (requestCode) {
            REQUEST_LISTEN -> if (grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }) beginListeningSetup()
            REQUEST_REMINDERS -> if (grantResults.firstOrNull() != PackageManager.PERMISSION_GRANTED)
                toastToPage("Notifications off-la irukku. App open irukkumbodhu mattum reminder theriyum.")
            REQUEST_DICTATION -> if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                beginDictation(offlineOnly)
            } else dictationEvent("error", "Mic permission kidaikkala.")
            REQUEST_CONTACTS -> {
                val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
                toastToPage(if (granted) "Phone contacts enabled." else "Contacts permission was not granted.")
                if (granted) web.post { web.evaluateJavascript("window.auraRefreshContacts&&window.auraRefreshContacts();", null) }
            }
            REQUEST_CALL -> {
                val number = pendingCall; pendingCall = null
                if (number != null && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) bridge.performCall(number) else if (number != null) bridge.dialNumber(number)
            }
            REQUEST_SMS -> {
                val text = pendingSms; pendingSms = null
                if (text != null && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) bridge.sendDirectSms(text.first, text.second) else if (text != null) bridge.openSmsComposer(text.first, text.second)
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_OVERLAY && Settings.canDrawOverlays(this)) beginListeningSetup()
    }

    private var voice: TextToSpeech? = null
    private var pendingSpeech: (() -> Unit)? = null
    private var voiceReady = false
    private var dictation: android.speech.SpeechRecognizer? = null
    private var offlineOnly = false

    private fun dictationEvent(kind: String, value: String = "") {
        if (isDestroyed) return
        val args = JSONArray().put(kind).put(value)
        web.evaluateJavascript("window.kairozDictation?.(...$args)", null)
    }

    private fun beginDictation(offline: Boolean) {
        if (dictation != null) {
            val active = dictation
            dictation = null
            active?.destroy()
            dictationEvent("end")
            return
        }
        offlineOnly = offline
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_DICTATION)
            return
        }
        try {
            val input = if (offline) {
                if (Build.VERSION.SDK_INT < 31 || !android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
                    dictationEvent("error", "Indha phone-la offline voice recognition available illa.")
                    return
                }
                android.speech.SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
            } else android.speech.SpeechRecognizer.createSpeechRecognizer(this)
            dictation = input
            input.setRecognitionListener(object : android.speech.RecognitionListener {
                private fun finish(kind: String, text: String) {
                    if (dictation !== input) return
                    dictation = null
                    input.destroy()
                    dictationEvent(kind, text)
                }
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onEndOfSpeech() {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onRmsChanged(rmsdB: Float) {
                    if (dictation === input && rmsdB.isFinite()) dictationEvent("level", rmsdB.toString())
                }
                override fun onError(error: Int) {
                    finish("error", when (error) {
                        12, 13 -> "Phone speech settings-la en-IN voice model install pannunga."
                        8 -> "Mic busy-ah irukku. Hands-free listening-a stop pannitu try pannunga."
                        else -> "Voice puriyala. Marubadiyum sollunga."
                    })
                }
                override fun onResults(results: Bundle?) {
                    val text = results?.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    if (text.isNullOrBlank()) onError(7) else finish("result", text)
                }
            })
            dictationEvent("start")
            input.startListening(Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                putExtra(android.speech.RecognizerIntent.EXTRA_PREFER_OFFLINE, offline)
            })
        } catch (_: Exception) {
            dictation?.destroy()
            dictation = null
            dictationEvent("error", "Phone speech service start aagala.")
        }
    }

    inner class AuraBridge(private val activity: MainActivity) {
        @JavascriptInterface fun openCalendar(title: String, start: Long) = activity.runOnUiThread {
            val intent = Intent(Intent.ACTION_INSERT, android.provider.CalendarContract.Events.CONTENT_URI)
                .putExtra(android.provider.CalendarContract.Events.TITLE, title.take(200))
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, start + 1800000L)
            try { activity.startActivity(intent) }
            catch (_: android.content.ActivityNotFoundException) { toastToPage("Calendar app kidaikkala.") }
        }
        @JavascriptInterface fun dictate(offline: Boolean) = activity.runOnUiThread { beginDictation(offline) }
        @JavascriptInterface fun stopSpeech() = activity.runOnUiThread {
            pendingSpeech = null
            voice?.stop()
        }
        @JavascriptInterface fun speakReply(text: String, pitch: Float, rate: Float) = activity.runOnUiThread {
            val play: () -> Unit = {
                voice?.let { engine ->
                    engine.setPitch(pitch.coerceIn(.75f, 1.25f))
                    engine.setSpeechRate(rate.coerceIn(.75f, 1.25f))
                    engine.stop()
                    text.chunked(TextToSpeech.getMaxSpeechInputLength()).forEachIndexed { i, part ->
                        engine.speak(part, TextToSpeech.QUEUE_ADD, null, "reply-$i")
                    }
                }
            }
            if (voiceReady) play() else {
                pendingSpeech = play
                if (voice == null) voice = TextToSpeech(activity) { status ->
                    web.post {
                        if (status == TextToSpeech.SUCCESS) {
                            voice?.preferTamilVoice()
                            voiceReady = true
                            pendingSpeech?.invoke()
                        } else {
                            voice?.shutdown()
                            voice = null
                            android.widget.Toast.makeText(activity, "Phone voice engine start aagala.", android.widget.Toast.LENGTH_SHORT).show()
                        }
                        pendingSpeech = null
                    }
                }
            }
        }
        @JavascriptInterface fun startBackgroundAssistant() = activity.runOnUiThread {
            android.app.AlertDialog.Builder(activity)
                .setTitle("Hands-free listening")
                .setMessage("Allow sending general voice questions to OVHcloud? Device commands remain on the phone.")
                .setPositiveButton("Allow cloud and start") { _, _ ->
                    getSharedPreferences("kairoz_privacy", MODE_PRIVATE).edit().putBoolean("background_cloud", true).apply()
                    beginListeningSetup()
                }
                .setNegativeButton("Device commands only") { _, _ ->
                    getSharedPreferences("kairoz_privacy", MODE_PRIVATE).edit().putBoolean("background_cloud", false).apply()
                    beginListeningSetup()
                }
                .setNeutralButton("Cancel", null)
                .show()
        }
        @JavascriptInterface fun stopBackgroundAssistant() = activity.runOnUiThread { stopService(Intent(activity, AuraVoiceService::class.java)) }
        @JavascriptInterface fun requestDeviceContacts() = activity.runOnUiThread { requestContacts() }
        @JavascriptInterface fun getContactsJson(): String {
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) return "[]"
            val result = JSONArray()
            val seen = mutableSetOf<String>()
            val projection = arrayOf(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER)
            var cursor: Cursor? = null
            try {
                cursor = contentResolver.query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI, projection, null, null, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC")
                cursor?.use { c ->
                    val nameColumn = c.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                    val phoneColumn = c.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                    while (c.moveToNext()) {
                        val name = c.getString(nameColumn)?.trim().orEmpty()
                        val phone = c.getString(phoneColumn)?.trim().orEmpty()
                        val key = name.lowercase() + "|" + phone.filter(Char::isDigit)
                        if (name.isNotBlank() && phone.isNotBlank() && seen.add(key)) result.put(org.json.JSONObject().put("name", name).put("phone", phone))
                    }
                }
            } catch (_: Exception) { }
            return result.toString()
        }

        @JavascriptInterface fun callNumber(rawNumber: String) = activity.runOnUiThread {
            val number = rawNumber.filter { it.isDigit() || it in "+*#,;" }
            if (number.isBlank()) return@runOnUiThread
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) performCall(number)
            else { pendingCall = number; activity.requestPermissions(arrayOf(Manifest.permission.CALL_PHONE), REQUEST_CALL) }
        }

        @JavascriptInterface fun sendSms(rawNumber: String, body: String) = activity.runOnUiThread {
            val number = rawNumber.filter { it.isDigit() || it in "+*#,;" }
            if (number.isBlank() || body.isBlank()) return@runOnUiThread
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED) {
                sendDirectSms(number, body)
            } else { pendingSms = number to body; activity.requestPermissions(arrayOf(Manifest.permission.SEND_SMS), REQUEST_SMS) }
        }

        fun performCall(number: String) {
            try { activity.startActivity(Intent(Intent.ACTION_CALL, Uri.fromParts("tel", number, null))) }
            catch (_: Exception) { dialNumber(number) }
        }

        fun dialNumber(number: String) {
            try { activity.startActivity(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number, null))) }
            catch (_: Exception) { toastToPage("No phone app is available on this device.") }
        }

        fun sendDirectSms(number: String, body: String) {
            try {
                @Suppress("DEPRECATION")
                val manager = if (Build.VERSION.SDK_INT >= 31) activity.getSystemService(SmsManager::class.java) else SmsManager.getDefault()
                manager.sendTextMessage(number, null, body, null, null)
                toastToPage("Message sent.")
            } catch (_: Exception) { openSmsComposer(number, body) }
        }

        fun openSmsComposer(number: String, body: String) {
            val intent = Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", number, null)).putExtra("sms_body", body)
            try { activity.startActivity(intent) } catch (_: Exception) { toastToPage("No messaging app is available on this device.") }
        }

        @JavascriptInterface fun setSilentMode(enabled: Boolean): String {
            val manager = activity.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 23 && !manager.isNotificationPolicyAccessGranted) {
                activity.runOnUiThread { activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)) }
                return "permission"
            }
            if (Build.VERSION.SDK_INT >= 23) manager.setInterruptionFilter(if (enabled) NotificationManager.INTERRUPTION_FILTER_NONE else NotificationManager.INTERRUPTION_FILTER_ALL)
            return "ok"
        }

        @JavascriptInterface fun scheduleAlert(id: String, title: String, atMillis: Long): Boolean {
            if (atMillis <= System.currentTimeMillis() || title.isBlank() || id.isBlank()) return false
            if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                activity.runOnUiThread { activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_REMINDERS) }
            }
            val alarm = activity.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            return try {
                val intent = alertIntent(id).putExtra("title", title.take(200))
                val pending = android.app.PendingIntent.getBroadcast(activity, 0, intent, android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE)
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending)
                true
            } catch (_: SecurityException) { false }
        }

        private fun alertIntent(id: String) = Intent(activity, ReminderReceiver::class.java)
            .setData(Uri.fromParts("kairoz-reminder", id, null))

        @JavascriptInterface fun cancelAlert(id: String) {
            val pending = android.app.PendingIntent.getBroadcast(activity, 0, alertIntent(id),
                android.app.PendingIntent.FLAG_NO_CREATE or android.app.PendingIntent.FLAG_IMMUTABLE) ?: return
            (activity.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pending)
            pending.cancel()
        }
    }
}
