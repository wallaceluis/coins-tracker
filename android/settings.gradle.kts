// App Android "Finanças": lê as notificações do banco e manda para a Edge Function do Supabase.
// Compilado pelo GitHub Actions (.github/workflows/android.yml); não precisa de Android Studio.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "financas-android"
include(":app")
