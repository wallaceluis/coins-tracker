package br.com.wallaceluis.financas

/**
 * Regras puras da captura (sem Android), testadas em src/test/.../CaptureTest.kt.
 * Quem lê o valor e o estabelecimento é a Edge Function no servidor; aqui só decidimos
 * O QUE sai do celular e montamos o corpo da requisição.
 */
object Capture {
    /** Endereço padrão da Edge Function do Supabase que recebe as notificações */
    const val DEFAULT_ENDPOINT = "https://qvttengcyrikcdncluyw.supabase.co/functions/v1/notify"

    /** Endereço padrão do app web (PWA) aberto dentro do APK */
    const val DEFAULT_WEB_URL = "https://financas-167-126-13-247.sslip.io/financas"

    private val TOKEN = Regex("^fin_[a-f0-9]{48}$")

    /** Valor em reais no texto ("R$ 45,90", "R$45", "BRL 10,00") */
    private val MONEY = Regex("""(R\$|BRL)\s?\d""", RegexOption.IGNORE_CASE)

    /**
     * Pacotes de bancos, carteiras e SMS mais comuns no Brasil. Os que estiverem instalados
     * já vêm marcados na primeira vez; a pessoa pode marcar qualquer outro app na lista.
     */
    val KNOWN_BANKS = setOf(
        "com.nu.production", // Nubank
        "com.itau", // Itaú
        "com.itau.iti", // iti
        "com.bradesco", // Bradesco
        "br.com.bradesco.next", // next
        "br.com.bb.android", // Banco do Brasil
        "br.com.gabba.Caixa", // CAIXA
        "com.santander.app", // Santander
        "br.com.intermedium", // Inter
        "com.c6bank.app", // C6 Bank
        "com.picpay", // PicPay
        "com.mercadopago.wallet", // Mercado Pago
        "br.com.uol.ps.myaccount", // PagBank
        "br.com.neon", // Neon
        "com.btg.pactual.banking", // BTG
        "br.com.original.bank", // Original
        "br.com.sicoobnet", // Sicoob
        "br.com.sicredi.app", // Sicredi
        "com.xp.carteira", // XP
        "br.com.will.app", // Will Bank
        "com.google.android.apps.messaging", // Mensagens (SMS do banco)
        "com.samsung.android.messaging", // Mensagens Samsung
    )

    fun isValidToken(token: String): Boolean = TOKEN.matches(token.trim())

    /**
     * Só sai do celular o que veio de um app escolhido E fala de dinheiro.
     * Assim mensagens pessoais, códigos e propaganda sem valor nunca são enviados.
     */
    fun shouldSend(pkg: String, ownPkg: String, selected: Set<String>, text: String): Boolean =
        pkg != ownPkg && pkg in selected && MONEY.containsMatchIn(text)

    /** Junta o texto: o "texto grande" (expandido) tem a mensagem inteira quando existe. */
    fun notificationText(text: CharSequence?, bigText: CharSequence?): String {
        val big = bigText?.toString()?.trim().orEmpty()
        val small = text?.toString()?.trim().orEmpty()
        return (if (big.length >= small.length) big else small).replace(Regex("\\s+"), " ")
    }

    /** Corpo JSON que a Edge Function espera: {"title": "...", "text": "..."} */
    fun payload(title: String, text: String): String =
        """{"title":${json(title.take(200))},"text":${json(text.take(1000))}}"""

    /** Chave para não mandar a mesma notificação duas vezes (o Android reposta ao atualizar) */
    fun dedupeKey(pkg: String, text: String): String = "$pkg|${text.lowercase()}"

    /** Escapa uma string para JSON (sem depender de org.json, que não roda nos testes da JVM) */
    fun json(s: String): String {
        val out = StringBuilder("\"")
        for (c in s) {
            when (c) {
                '"' -> out.append("\\\"")
                '\\' -> out.append("\\\\")
                '\n' -> out.append("\\n")
                '\r' -> out.append("\\r")
                '\t' -> out.append("\\t")
                else -> if (c < ' ') out.append(String.format("\\u%04x", c.code)) else out.append(c)
            }
        }
        return out.append('"').toString()
    }
}
