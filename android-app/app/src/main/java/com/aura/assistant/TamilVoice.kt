package com.aura.assistant

import android.speech.tts.TextToSpeech
import java.util.Locale

fun TextToSpeech.preferTamilVoice() {
    val female = Regex("female|woman|pallavi|heera|swara|aditi|veena|shruti|shobana", RegexOption.IGNORE_CASE)
    val installed = voices.orEmpty().filter {
        it.locale.language == "ta" && !it.isNetworkConnectionRequired &&
            "notInstalled" !in it.features.orEmpty()
    }
    val choice = installed.sortedWith(compareByDescending<android.speech.tts.Voice> {
        female.containsMatchIn(it.name)
    }.thenByDescending { it.locale.country == "IN" }.thenByDescending { it.quality }).firstOrNull()
    if (choice != null) voice = choice
    else {
        val tamil = Locale.forLanguageTag("ta-IN")
        if (isLanguageAvailable(tamil) >= TextToSpeech.LANG_AVAILABLE) language = tamil
    }
}
