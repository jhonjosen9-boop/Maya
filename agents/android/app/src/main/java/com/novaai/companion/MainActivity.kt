package com.novaai.companion

import android.content.Intent
import android.os.Bundle
import android.speech.RecognizerIntent
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

class MainActivity : ComponentActivity() {
    private lateinit var executor: DeviceCommandExecutor
    private lateinit var bridge: NovaWebSocketClient

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        executor = DeviceCommandExecutor(this)
        var statusUpdater: ((String) -> Unit)? = null
        bridge = NovaWebSocketClient(executor) { status -> statusUpdater?.invoke(status) }

        setContent {
            var serverUrl by remember { mutableStateOf("wss://YOUR_NOVA_HOST/ws/device-bridge") }
            var pairingCode by remember { mutableStateOf("NOVA-") }
            var statusText by remember { mutableStateOf("Disconnected") }
            var commandInput by remember { mutableStateOf("") }

            statusUpdater = { s -> runOnUiThread { statusText = s } }

            val voiceLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.StartActivityForResult()
            ) { result ->
                val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                val spoken = matches?.firstOrNull()
                if (!spoken.isNullOrBlank()) {
                    bridge.sendVoiceToPc(spoken)
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFF06090F))
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("Nova AI Companion", style = MaterialTheme.typography.headlineSmall, color = Color(0xFF38BDF8))
                Text("Status: $statusText", color = Color(0xFFCBD5E1))

                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    label = { Text("Nova WebSocket URL") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = pairingCode,
                    onValueChange = { pairingCode = it },
                    label = { Text("Pairing Code") },
                    modifier = Modifier.fillMaxWidth()
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { bridge.connect(serverUrl, pairingCode) }) {
                        Text("Pair Device")
                    }
                    OutlinedButton(onClick = {
                        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        }
                        voiceLauncher.launch(intent)
                    }) {
                        Text("Voice to PC")
                    }
                }

                OutlinedTextField(
                    value = commandInput,
                    onValueChange = { commandInput = it },
                    label = { Text("Send Command to PC") },
                    modifier = Modifier.fillMaxWidth()
                )
                Button(onClick = {
                    if (commandInput.isNotBlank()) {
                        bridge.sendVoiceToPc(commandInput)
                        commandInput = ""
                    }
                }) {
                    Text("Send to Nova AI")
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        bridge.disconnect()
    }
}
