plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.novaai.companion"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.novaai.companion"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "4.0.0"
    }

    buildFeatures {
        compose = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.compose.material3:material3:1.3.0")
    implementation("androidx.compose.ui:ui:1.7.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
