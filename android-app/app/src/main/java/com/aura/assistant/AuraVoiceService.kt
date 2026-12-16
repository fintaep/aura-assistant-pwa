package com.aura.assistant

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.ContactsContract
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.telephony.SmsManager
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.net.HttpURLConnection
import java.net.URL

class AuraVoiceService : Service(), TextToSpeech.OnInitListener {
    companion object {
        const val ACTION_START = "com.aura.assistant.START_LISTENING"
        const val ACTION_STOP = "com.aura.assistant.STOP_LISTENING"
        private const val CHANNEL = "aura-microphone"
        private const val NOTIFICATION_ID = 7101
    }

    private val handler = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var speechReady = false
    private var busy = false
    private var awaitingCommand = false
    private var overlay: LinearLayout? = null
    private var overlayText: TextView? = null
    private var orbView: AuraOrbView? = null
    private var removeOverlay: Runnable? = null
    private var retryMs = 800L
    private var ttsRestart: Runnable? = null

    override fun onCreate() {
        super.onCreate()
        createChannel()
        tts = TextToSpeech(this, this)
        if (SpeechRecognizer.isRecognitionAvailable(this)) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this).apply {
                setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: android.os.Bundle?) { busy = true }
                    override fun onBeginningOfSpeech() { busy = true }
                    override fun onRmsChanged(rmsdB: Float) { }
                    override fun onBufferReceived(buffer: ByteArray?) { }
                    override fun onEndOfSpeech() { }
                    override fun onError(error: Int) { busy = false; retryListening(error) }
                    override fun onResults(results: android.os.Bundle?) {
                        busy = false
                        retryMs = 800L
                        val phrase = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                        handlePhrase(phrase)
                    }
                    override fun onPartialResults(partialResults: android.os.Bundle?) { }
                    override fun onEvent(eventType: Int, params: android.os.Bundle?) { }
                })
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) { stopSelf(); return START_NOT_STICKY }
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        else startForeground(NOTIFICATION_ID, notification())
        if (recognizer == null) { speak("Speech recognition is unavailable on this phone."); stopSelf(); return START_NOT_STICKY }
        startListening()
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        recognizer?.cancel()
        recognizer?.destroy()
        recognizer = null
        tts?.stop(); tts?.shutdown(); tts = null
        removeOrb()
        super.onDestroy()
    }

    override fun onInit(status: Int) {
        speechReady = status == TextToSpeech.SUCCESS
        if (speechReady) {
            val tamil = Locale.forLanguageTag("ta-IN")
            val engine = tts
            if (engine != null && engine.isLanguageAvailable(tamil) >= TextToSpeech.LANG_AVAILABLE) {
                engine.language = tamil
                val female = Regex("female|woman|pallavi|heera|swara|aditi|veena", RegexOption.IGNORE_CASE)
                engine.voices?.firstOrNull { it.locale.language == "ta" && female.containsMatchIn(it.name) }
                    ?.let { engine.voice = it }
            }
            engine?.setPitch(1.1f)
            tts?.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) { }
                override fun onDone(utteranceId: String?) { handler.post { if (!busy) startListening() } }
                @Deprecated("Deprecated in Java") override fun onError(utteranceId: String?) { handler.post { if (!busy) startListening() } }
            })
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "KAIROZ hands-free microphone", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Visible status while KAIROZ listens for its wake phrase"
            })
        }
    }

    private fun notification() : android.app.Notification {
        val stop = PendingIntent.getService(this, 1, Intent(this, AuraVoiceService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("KAIROZ is listening")
            .setContentText("Say “Hey Kairoz”. Tap Stop to turn off the microphone.")
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .addAction(android.R.drawable.ic_media_pause, "Stop", stop)
            .build()
    }

    private fun startListening() {
        if (busy || recognizer == null || !hasMicPermission()) return
        try {
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, false)
            }
            recognizer?.startListening(intent)
            busy = true
        } catch (_: Exception) { busy = false; retryListening(SpeechRecognizer.ERROR_RECOGNIZER_BUSY) }
    }

    private fun retryListening(error: Int) {
        if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS || !hasMicPermission()) {
            updateOverlay("Microphone access is off")
            return
        }
        handler.postDelayed({ busy = false; startListening() }, retryMs)
        retryMs = (retryMs * 1.7).toLong().coerceAtMost(6000L)
    }

    private fun hasMicPermission() = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun handlePhrase(raw: String) {
        val phrase = raw.trim()
        val lower = phrase.lowercase(Locale.getDefault())
        val wake = listOf("hey kairoz", "hey kairos").map { it to lower.indexOf(it) }.filter { it.second >= 0 }.minByOrNull { it.second }
        val wakeIndex = wake?.second ?: -1
        if (awaitingCommand) {
            awaitingCommand = false
            runCommand(phrase)
            return
        }
        if (wakeIndex < 0) { handler.postDelayed({ startListening() }, 350); return }
        val trigger = wake?.first?.length ?: 0
        val command = phrase.substring((wakeIndex + trigger).coerceAtMost(phrase.length)).trim().trimStart(',', ':', '.', ' ')
        showOrb(if (command.isBlank()) "Listening…" else command)
        if (command.isBlank()) { awaitingCommand = true; speak("Yes?") } else runCommand(command)
    }

    private fun runCommand(command: String) {
        val response = executeCommand(command)
        if (response == null) { askAuraAI(command); return }
        showOrb(response)
        MainActivity.deliverVoiceResult(command, response)
        speak(response)
    }

    private fun executeCommand(raw: String): String? {
        val s = raw.trim().lowercase(Locale.getDefault())
        if (Regex("\\b(your name|who are you|what are you called|what is your name|what's your name)\\b").containsMatchIn(s)) return "Naan KAIROZ, unga personal assistant."
        if (Regex("\\b(what(?:'s| is)?\\s+)?(?:the\\s+)?(?:current\\s+)?time\\b").containsMatchIn(s)) {
            return "Ippo time " + LocalTime.now().format(DateTimeFormatter.ofPattern("h:mm a", Locale.getDefault())) + "."
        }
        val reminder = Regex("(?:remind me|reminder)\\s+(?:in|after|for)\\s+(\\d+)\\s*(minutes?|mins?)\\s*(?:to|for|about)?\\s*(.*)").find(s)
        if (reminder != null) {
            val minutes = reminder.groupValues[1].toLongOrNull() ?: 0L
            val title = reminder.groupValues[3].ifBlank { "Reminder" }
            scheduleReminder(title, System.currentTimeMillis() + minutes * 60_000L)
            return "Sari, $minutes minutes la $title pathi remind panren."
        }
        if (s.contains("silent") || s.contains("mute my phone") || s.contains("put it on silent")) {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 23 && !manager.isNotificationPolicyAccessGranted) {
                postSettingsNotification("Allow Do Not Disturb access", Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
                return "Tap the KAIROZ notification to allow silent mode access, then say it again."
            }
            if (Build.VERSION.SDK_INT >= 23) manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE)
            return "Silent mode is on."
        }
        if (s.contains("turn off silent") || s.contains("unmute")) {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 23 && manager.isNotificationPolicyAccessGranted) manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
            return "Silent mode is off."
        }
        val call = Regex("^call\\s+(.+)$").find(s)
        if (call != null) return callPerson(call.groupValues[1])
        val message = Regex("^(?:send\\s+)?(?:a\\s+)?(?:message|text)\\s+(?:to\\s+)?(.+?)\\s+(?:saying\\s+)?(.+)$").find(raw.trim())
        if (message != null) return messagePerson(message.groupValues[1], message.groupValues[2])
        return null
    }

    private fun askAuraAI(question: String) {
        if (!getSharedPreferences("kairoz_privacy", MODE_PRIVATE).getBoolean("background_cloud", false)) {
            val message = "Local voice AI is unavailable on this device. Open hands-free settings to allow cloud answers."
            showOrb(message)
            MainActivity.deliverVoiceResult(question, message)
            speak(message)
            return
        }
        showOrb("KAIROZ is thinking…")
        Thread {
            var responseText = "I couldn’t reach KAIROZ AI right now. Please try again in a moment."
            try {
                val connection = (URL("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 20_000
                    readTimeout = 60_000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                }
                val messages = org.json.JSONArray()
                    .put(JSONObject().put("role", "system").put("content", "You are KAIROZ, a helpful voice assistant. Always reply in natural Tanglish using Latin letters, in a warm conversational tone. Preserve code and names exactly. Do not claim to perform phone calls, send messages, change settings, or set reminders; KAIROZ only performs those through its explicit device command handlers."))
                    .put(JSONObject().put("role", "user").put("content", question))
                val body = JSONObject().put("model", "Qwen3.5-397B-A17B").put("messages", messages).put("temperature", 0.6).put("max_tokens", 420)
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
                val payload = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                if (connection.responseCode in 200..299) {
                    responseText = JSONObject(payload).getJSONArray("choices").getJSONObject(0).getJSONObject("message").getString("content").trim()
                }
                connection.disconnect()
            } catch (_: Exception) { }
            val answer = responseText
            handler.post {
                showOrb(answer)
                MainActivity.deliverVoiceResult(question, answer)
                speak(answer)
            }
        }.start()
    }

    private fun findNumber(name: String): Pair<String, String>? {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) return null
        var cursor: android.database.Cursor? = null
        try {
            cursor = contentResolver.query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER), null, null, null)
            val choices = mutableListOf<Pair<String, String>>()
            cursor?.use { c ->
                val ni = c.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val pi = c.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                while (c.moveToNext()) {
                    val n = c.getString(ni)?.trim().orEmpty(); val p = c.getString(pi)?.trim().orEmpty()
                    if (n.isNotBlank() && p.isNotBlank()) choices.add(n to p)
                }
            }
            val query = name.trim().lowercase(Locale.getDefault())
            return choices.firstOrNull { it.first.lowercase(Locale.getDefault()) == query }
                ?: choices.firstOrNull { it.first.lowercase(Locale.getDefault()).startsWith(query) }
                ?: choices.firstOrNull { it.first.lowercase(Locale.getDefault()).contains(query) }
        } catch (_: Exception) { return null } finally { cursor?.close() }
    }

    private fun callPerson(name: String): String {
        val target = findNumber(name) ?: return "I couldn’t find $name. Open KAIROZ and allow Contacts access, then try again."
        val action = if (ContextCompat.checkSelfPermission(this, Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) Intent.ACTION_CALL else Intent.ACTION_DIAL
        val callIntent = Intent(action, Uri.fromParts("tel", target.second.filter { it.isDigit() || it in "+*#,;" }, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try { startActivity(callIntent); "Calling ${target.first}." } catch (_: Exception) {
            postSettingsNotification("Tap to call ${target.first}", Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", target.second, null)))
            "I’ve prepared a call to ${target.first}. Tap the KAIROZ notification to continue."
        }
    }

    private fun messagePerson(name: String, body: String): String {
        val target = findNumber(name) ?: return "I couldn’t find $name. Open KAIROZ and allow Contacts access, then try again."
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED) {
            return try {
                @Suppress("DEPRECATION")
                SmsManager.getDefault().sendTextMessage(target.second, null, body, null, null)
                "Message sent to ${target.first}."
            } catch (_: Exception) { openMessage(target.first, target.second, body) }
        }
        return openMessage(target.first, target.second, body)
    }

    private fun openMessage(name: String, number: String, body: String): String {
        val intent = Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", number, null)).putExtra("sms_body", body).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try { startActivity(intent); "I’ve opened a message to $name. Review it and press send." } catch (_: Exception) {
            postSettingsNotification("Tap to message $name", intent)
            "I’ve prepared a message to $name. Tap the KAIROZ notification to continue."
        }
    }

    private fun scheduleReminder(title: String, at: Long) {
        val manager = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val request = (title.hashCode() xor at.toInt()) and Int.MAX_VALUE
        val pending = PendingIntent.getBroadcast(this, request, Intent(this, ReminderReceiver::class.java).putExtra("title", title), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        if (Build.VERSION.SDK_INT >= 23) manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending) else manager.set(AlarmManager.RTC_WAKEUP, at, pending)
    }

    private fun postSettingsNotification(title: String, intent: Intent) {
        val open = PendingIntent.getActivity(this, title.hashCode(), intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notice = NotificationCompat.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle(title).setContentText("Tap to continue in Android settings or the phone app.").setContentIntent(open).setAutoCancel(true).build()
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(title.hashCode(), notice)
    }

    private fun speak(text: String) {
        if (!speechReady || tts == null) { handler.postDelayed({ startListening() }, 900); return }
        ttsRestart?.let(handler::removeCallbacks)
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "aura-${System.currentTimeMillis()}")
        ttsRestart = Runnable { if (!busy) startListening() }.also { handler.postDelayed(it, (1800 + text.length * 80L).coerceAtMost(10000L)) }
        handler.postDelayed({ removeOrb() }, 9000L)
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun showOrb(message: String) {
        if (!Settings.canDrawOverlays(this)) return
        val wm = getSystemService(WINDOW_SERVICE) as WindowManager
        if (overlay == null) {
            val root = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(dp(20), dp(18), dp(20), dp(16))
                background = android.graphics.drawable.GradientDrawable().apply { setColor(0xEE171622.toInt()); cornerRadius = dp(30).toFloat(); setStroke(dp(1), 0x66FFFFFF) }
            }
            val orb = AuraOrbView(this)
            root.addView(orb, LinearLayout.LayoutParams(dp(210), dp(210)))
            val text = TextView(this).apply { setTextColor(-1); textSize = 16f; gravity = Gravity.CENTER; maxLines = 3; setText("KAIROZ") }
            root.addView(text, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
            val close = Button(this).apply { setText("Close"); setOnClickListener { removeOrb() } }
            root.addView(close, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))
            val overlayType = if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY else WindowManager.LayoutParams.TYPE_PHONE
            val params = WindowManager.LayoutParams(dp(280), WindowManager.LayoutParams.WRAP_CONTENT, overlayType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT).apply { gravity = Gravity.CENTER }
            try { wm.addView(root, params); overlay = root; overlayText = text; orbView = orb } catch (_: Exception) { return }
        }
        overlayText?.text = message
        removeOverlay?.let(handler::removeCallbacks)
        removeOverlay = Runnable { removeOrb() }.also { handler.postDelayed(it, 12_000L) }
    }

    private fun updateOverlay(message: String) { showOrb(message) }

    private fun removeOrb() {
        removeOverlay?.let(handler::removeCallbacks); removeOverlay = null
        val root = overlay ?: return
        try { (getSystemService(WINDOW_SERVICE) as WindowManager).removeView(root) } catch (_: Exception) { }
        overlay = null; overlayText = null; orbView = null
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
