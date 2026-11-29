plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Assinatura do APK. Para o Android aceitar atualizações por cima, todas as versões precisam
// ser assinadas com a MESMA chave. No GitHub Actions ela vem dos secrets do repositório
// (ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD).
// Sem eles, o build usa a chave de debug (funciona, mas cada build pode exigir desinstalar antes).
val keystoreFile = System.getenv("ANDROID_KEYSTORE_FILE")?.let { file(it) }?.takeIf { it.exists() }

android {
    namespace = "br.com.wallaceluis.financas"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.com.wallaceluis.financas"
        minSdk = 26 // Android 8.0+
        targetSdk = 35
        // O número de versão vem do número do build no Actions (sempre crescente)
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0.${System.getenv("GITHUB_RUN_NUMBER") ?: "0"}"
    }

    signingConfigs {
        if (keystoreFile != null) {
            create("release") {
                storeFile = keystoreFile
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
}
