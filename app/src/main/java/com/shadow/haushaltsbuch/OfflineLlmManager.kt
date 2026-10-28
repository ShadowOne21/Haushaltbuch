package com.shadow.haushaltsbuch

import android.content.Context
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.LogSeverity
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * On-device LiteRT-LM inference. The model is imported by the user via
 * Android's local file picker. Never bundle model weights or request INTERNET.
 */
class OfflineLlmManager(private val context: Context) {
    fun interface Callback { fun onResult(success: Boolean, message: String) }

    private val executor = Executors.newSingleThreadExecutor()
    private val prefs = context.getSharedPreferences("haushaltsbuch.llm.v1", Context.MODE_PRIVATE)
    private val folder = File(context.filesDir, "local-model")
    private val model = File(folder, "active.litertlm")
    private var recoveredPreviousModel = false

    init {
        // Model replacement may be interrupted by app process termination.
        // Restore previous content before the model status is exposed to the UI.
        try {
            val recovered = ModelFileRecovery.recover(folder, MIN_BYTES)
            recoveredPreviousModel = recovered.restoredPrevious
            if (recovered.switchedModelMayHaveStaleMetadata) {
                prefs.edit().remove("sha256").remove("bytes").apply()
            }
        } catch (_: Exception) {
            // Status stays unavailable when recovery cannot complete.
        }
    }

    fun status(): String {
        val valid = model.isFile && model.length() >= MIN_BYTES
        return JSONObject().apply {
            put("installed", valid)
            put("bytes", if (valid) model.length() else 0L)
            put("sha256", if (valid) prefs.getString("sha256", "") else "")
            put("backend", "CPU")
            put("runtime", "LiteRT-LM 0.18.0")
            put("recoveredPrevious", recoveredPreviousModel)
        }.toString()
    }

    fun importModel(uri: Uri, callback: Callback) {
        executor.execute {
            var partial: File? = null
            try {
                if (!isLocalUri(uri)) throw IllegalArgumentException("not_local")
                val name = context.contentResolver.query(uri,
                    arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) cursor.getString(0) else null
                } ?: throw IllegalArgumentException("name")
                if (!name.lowercase().endsWith(".litertlm"))
                    throw IllegalArgumentException("extension")
                val expectedSize = context.contentResolver.query(uri,
                    arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getLong(0) else -1L
                } ?: -1L
                if (expectedSize > MAX_BYTES) throw IllegalArgumentException("too_large")
                if (!folder.exists() && !folder.mkdirs()) throw IllegalStateException("directory")
                val freeBytes = StatFs(folder.absolutePath).availableBytes
                if (freeBytes < MIN_BYTES + KEEP_FREE_BYTES ||
                    (expectedSize > 0 && freeBytes < expectedSize + KEEP_FREE_BYTES))
                    throw IllegalStateException("space")
                val staging = File(folder, "import-" + System.nanoTime() + ".part")
                partial = staging
                var count = 0L
                var nextSpaceCheck = SPACE_CHECK_INTERVAL
                val hash = MessageDigest.getInstance("SHA-256")
                context.contentResolver.openInputStream(uri)?.use { input ->
                    FileOutputStream(staging).use { output ->
                        val buffer = ByteArray(256 * 1024)
                        while (true) {
                            val n = input.read(buffer)
                            if (n == -1) break
                            if (n <= 0) continue
                            count += n.toLong()
                            if (count > MAX_BYTES) throw IllegalArgumentException("too_large")
                            // A provider may omit or misreport its file size.
                            // Re-check free storage during copy to protect other app data.
                            if (count >= nextSpaceCheck) {
                                if (StatFs(folder.absolutePath).availableBytes < KEEP_FREE_BYTES)
                                    throw IllegalStateException("low_storage")
                                nextSpaceCheck = count + SPACE_CHECK_INTERVAL
                            }
                            hash.update(buffer, 0, n)
                            output.write(buffer, 0, n)
                        }
                        output.fd.sync()
                    }
                } ?: throw IllegalArgumentException("unreadable")
                if (count < MIN_BYTES) throw IllegalArgumentException("too_small")
                val sha = hash.digest().joinToString("") { "%02x".format(it) }
                val previous = File(folder, "previous.litertlm")
                if (previous.exists() && !previous.delete()) throw IllegalStateException("previous")
                val existed = model.exists()
                if (existed && !model.renameTo(previous)) throw IllegalStateException("backup")
                if (!staging.renameTo(model)) {
                    if (existed) previous.renameTo(model)
                    throw IllegalStateException("rename")
                }
                // Commit metadata before dropping the rollback copy. On failure,
                // try to bring back the previous model and report an error.
                if (!prefs.edit().putString("sha256", sha).putLong("bytes", count).commit()) {
                    if (!model.delete()) throw IllegalStateException("cannot_rollback_model")
                    if (existed && !previous.renameTo(model))
                        throw IllegalStateException("cannot_restore_previous")
                    throw IllegalStateException("metadata")
                }
                partial = null
                previous.delete()
                recoveredPreviousModel = false
                callback.onResult(true, status())
            } catch (_: Exception) {
                callback.onResult(false, "Modellimport fehlgeschlagen. Nur lokale .litertlm-Dateien mit genügend freiem Speicher sind erlaubt.")
            } finally {
                partial?.delete()
            }
        }
    }

    fun generate(question: String, verifiedFacts: String, callback: Callback) {
        if (question.isBlank() || question.length > 350 || verifiedFacts.length > 2400) {
            callback.onResult(false, "Ungültige lokale KI-Anfrage.")
            return
        }
        executor.execute {
            if (!model.isFile || model.length() < MIN_BYTES) {
                callback.onResult(false, "Noch kein lokales KI-Modell importiert.")
                return@execute
            }
            var engine: Engine? = null
            try {
                Engine.setNativeMinLogSeverity(LogSeverity.ERROR)
                val preparedEngine = Engine(EngineConfig(
                    modelPath = model.absolutePath,
                    backend = Backend.CPU(),
                    cacheDir = context.cacheDir.absolutePath
                ))
                // LiteRT-LM forbids close() when initialize() failed.
                preparedEngine.initialize()
                engine = preparedEngine
                val conversation = preparedEngine.createConversation(ConversationConfig(
                    systemInstruction = Contents.of(SYSTEM_INSTRUCTION)
                ))
                val response = try {
                    conversation.sendMessage(
                        "Frage:\n" + question + "\n\nVerifizierte Finanzdaten:\n"
                        + verifiedFacts.take(2400) +
                        "\n\nErkläre die Zahlen nur qualitativ. Gib keine eigenen Zahlen aus."
                    ).toString()
                } finally {
                    conversation.close()
                }
                if (response.isBlank()) throw IllegalStateException("empty")
                callback.onResult(true, response.take(1400))
            } catch (_: Throwable) {
                callback.onResult(false,
                    "Das lokale Modell konnte diese Frage nicht bearbeiten. Die geprüften Finanzwerte bleiben verfügbar.")
            } finally {
                // Only successfully initialized engines are owned and closed.
                try { engine?.close() } catch (_: Exception) {}
            }
        }
    }

    fun removeModel(callback: Callback) {
        executor.execute {
            val ok = ModelFileRecovery.removeAll(folder)
            if (ok) prefs.edit().clear().apply()
            callback.onResult(ok, if (ok) "Lokales Modell entfernt." else "Modell konnte nicht entfernt werden.")
        }
    }

    fun shutdown() { executor.shutdown() }

    companion object {
        private const val MIN_BYTES = 32L * 1024L * 1024L
        private const val MAX_BYTES = 6L * 1024L * 1024L * 1024L
        private const val KEEP_FREE_BYTES = 128L * 1024L * 1024L
        private const val SPACE_CHECK_INTERVAL = 8L * 1024L * 1024L
        private const val SYSTEM_INSTRUCTION =
            "Du bist ein lokaler deutscher Finanz-Erklaerassistent. " +
            "Du bekommst ausschliesslich verifizierte Zusammenfassungen. " +
            "Aendere niemals Buchungen. Antworte kurz, sachlich, ohne neue Geldbetraege, " +
            "ohne Ziffern, Kontonummern, IBANs oder Versprechen. " +
            "Wenn keine Fakten vorliegen, sage, dass eine quantitative Antwort unmoeglich ist."

        fun isLocalUri(uri: Uri?): Boolean {
            if (uri == null || uri.scheme != "content") return false
            return uri.authority == "com.android.providers.downloads.documents"
                || uri.authority == "com.android.externalstorage.documents"
        }
    }
}
