package br.com.wallaceluis.financas

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * Configuração da captura: acesso às notificações, token, quais apps ler e um botão de teste.
 * Montada em código (sem XML nem bibliotecas) para o APK ficar pequeno.
 */
class SettingsActivity : Activity() {
    private lateinit var prefs: Prefs
    private lateinit var root: LinearLayout
    private var showAll = false

    private val accent = Color.parseColor("#6366f1")
    private val up = Color.parseColor("#10b981")
    private val down = Color.parseColor("#f43f5e")
    private val muted = Color.parseColor("#8a94a8")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        preselectBanks()
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(32))
        }
        setContentView(ScrollView(this).apply { addView(root) })
    }

    override fun onResume() {
        super.onResume()
        render() // volta das configurações do Android com o status atualizado
    }

    private fun render() {
        root.removeAllViews()
        title("Captura de gastos")
        note("Lê as notificações dos apps de banco que você escolher e lança o gasto no Finanças para você revisar. Só notificações com valor em R$ saem do celular.")

        // 1. Acesso às notificações
        val access = hasAccess()
        section("1. Acesso às notificações")
        status(if (access) "Permitido" else "Ainda não permitido", access)
        button(if (access) "Revisar permissão" else "Permitir acesso", primary = !access) {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        // 2. Token
        val hasToken = Capture.isValidToken(prefs.token)
        section("2. Token do espaço")
        status(if (hasToken) "Configurado" else "Falta o token", hasToken)
        note("No app: Ajustes → Gastos pelas notificações → \"Ativar neste celular\" (preenche sozinho). Ou gere um token lá e cole aqui.")
        val tokenField = EditText(this).apply {
            hint = "fin_..."
            setText(prefs.token)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
            textSize = 13f
            typeface = Typeface.MONOSPACE
        }
        root.addView(tokenField)
        button("Salvar token") {
            val value = tokenField.text.toString().trim()
            if (Capture.isValidToken(value)) {
                prefs.token = value
                toast("Token salvo")
                render()
            } else toast("Token inválido: deve começar com fin_")
        }

        // 3. Apps
        section("3. Apps lidos (${prefs.selectedApps.size})")
        note("Marque os apps dos seus bancos e cartões. O de Mensagens serve para SMS do banco.")
        val apps = installedApps()
        val known = apps.filter { it.first in Capture.KNOWN_BANKS || it.first in prefs.selectedApps }
        val list = if (showAll) apps else known
        if (list.isEmpty()) note("Nenhum banco conhecido instalado. Toque em \"Mostrar todos os apps\".")
        for ((pkg, label) in list) {
            root.addView(CheckBox(this).apply {
                text = label
                isChecked = pkg in prefs.selectedApps
                setOnCheckedChangeListener { _, checked ->
                    prefs.selectedApps = if (checked) prefs.selectedApps + pkg else prefs.selectedApps - pkg
                }
            })
        }
        button(if (showAll) "Mostrar só bancos" else "Mostrar todos os apps") {
            showAll = !showAll
            render()
        }

        // 4. Teste
        section("4. Testar")
        button("Enviar notificação de teste", primary = true) { sendTest() }
        note("Cria um lançamento \"TESTE DO APP\" de R$ 1,00 em Lançamentos → Para revisar. Depois é só descartar.")

        // Histórico
        if (prefs.log.isNotEmpty()) {
            section("Últimos envios")
            for (line in prefs.log.reversed()) note(line)
        }
        if (prefs.queue.isNotEmpty()) note("${prefs.queue.size} aguardando internet para reenviar.")

        section("Bateria")
        note("Em alguns celulares (Xiaomi, Samsung, Motorola) o sistema fecha apps em segundo plano. Se parar de capturar, deixe o Finanças como \"Sem restrições\" em Bateria.")
        button("Abrir configurações de bateria") {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }

    private fun sendTest() {
        if (!Capture.isValidToken(prefs.token)) return toast("Salve o token primeiro")
        val json = Capture.payload("Teste", "Compra de R$ 1,00 aprovada em TESTE DO APP")
        Thread {
            val r = Sender.post(prefs.endpoint, prefs.token, json)
            runOnUiThread {
                toast(Sender.describe(r))
                prefs.addLog("teste · ${Sender.describe(r)}")
                render()
            }
        }.start()
    }

    /** Na primeira abertura, marca os bancos conhecidos que estão instalados */
    private fun preselectBanks() {
        if (prefs.appsInitialized) return
        prefs.selectedApps = installedApps().map { it.first }.filter { it in Capture.KNOWN_BANKS }.toSet()
        prefs.appsInitialized = true
    }

    /** Apps com ícone na tela inicial: (pacote, nome), em ordem alfabética */
    private fun installedApps(): List<Pair<String, String>> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val found = packageManager.queryIntentActivities(intent, PackageManager.MATCH_ALL)
        return found
            .map { it.activityInfo.packageName to it.loadLabel(packageManager).toString() }
            .filter { it.first != packageName }
            .distinctBy { it.first }
            .sortedBy { it.second.lowercase() }
    }

    private fun hasAccess(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners").orEmpty()
        return enabled.contains(ComponentName(this, BankNotificationListener::class.java).flattenToString())
    }

    // ---------- Blocos visuais ----------
    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun title(text: String) = root.addView(TextView(this).apply {
        this.text = text
        textSize = 24f
        setTypeface(typeface, Typeface.BOLD)
    })

    private fun section(text: String) = root.addView(TextView(this).apply {
        this.text = text
        textSize = 16f
        setTypeface(typeface, Typeface.BOLD)
        setPadding(0, dp(24), 0, dp(6))
    })

    private fun note(text: String) = root.addView(TextView(this).apply {
        this.text = text
        textSize = 13f
        setTextColor(muted)
        setPadding(0, dp(2), 0, dp(6))
    })

    private fun status(text: String, ok: Boolean) = root.addView(TextView(this).apply {
        this.text = if (ok) "● $text" else "○ $text"
        textSize = 14f
        setTextColor(if (ok) up else down)
        setTypeface(typeface, Typeface.BOLD)
    })

    private fun button(text: String, primary: Boolean = false, onClick: (View) -> Unit) =
        root.addView(Button(this).apply {
            this.text = text
            isAllCaps = false
            gravity = Gravity.CENTER
            if (primary) {
                setTextColor(Color.WHITE)
                background = GradientDrawable().apply {
                    cornerRadius = dp(12).toFloat()
                    setColor(accent)
                }
            }
            setOnClickListener(onClick)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply { topMargin = dp(6) }
        })

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()
}
