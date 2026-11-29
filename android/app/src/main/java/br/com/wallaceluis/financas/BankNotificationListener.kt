package br.com.wallaceluis.financas

import android.app.Notification
import android.content.pm.PackageManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Recebe cada notificação do celular (depois que a pessoa dá o "acesso a notificações").
 * Só as dos apps escolhidos e que falam de dinheiro (R$) são enviadas para o servidor.
 */
class BankNotificationListener : NotificationListenerService() {
    /** Últimas notificações enviadas (chave -> horário), para não mandar a mesma duas vezes */
    private val recent = LinkedHashMap<String, Long>()

    override fun onListenerConnected() {
        Sender.flush(this)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        // Notificações em grupo (resumo "3 novas mensagens") não têm o texto da compra
        if (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

        val extras = sbn.notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = Capture.notificationText(
            extras.getCharSequence(Notification.EXTRA_TEXT),
            extras.getCharSequence(Notification.EXTRA_BIG_TEXT),
        )
        val prefs = Prefs(this)
        if (!Capture.shouldSend(sbn.packageName, packageName, prefs.selectedApps, "$title $text")) return

        val key = Capture.dedupeKey(sbn.packageName, text)
        val now = System.currentTimeMillis()
        recent.entries.removeAll { now - it.value > DEDUPE_MS }
        if (recent.containsKey(key)) return
        recent[key] = now

        Sender.enqueue(this, Capture.payload(title, text), appLabel(sbn.packageName))
    }

    private fun appLabel(pkg: String): String = try {
        val info = packageManager.getApplicationInfo(pkg, 0)
        packageManager.getApplicationLabel(info).toString()
    } catch (_: PackageManager.NameNotFoundException) {
        pkg
    }

    companion object {
        /** O Android reposta a mesma notificação quando ela é atualizada */
        const val DEDUPE_MS = 2 * 60_000L
    }
}
