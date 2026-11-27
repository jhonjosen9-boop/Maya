package com.novaai.companion

import android.os.Build
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject

class NovaWebSocketClient(
    private val executor: DeviceCommandExecutor,
    private val onStatusChange: (String) -> Unit
) {
    private val client = OkHttpClient()
    private var socket: WebSocket? = null
    private val deviceId = "and-${Build.MODEL.lowercase().replace(" ", "-")}"

    fun connect(wsUrl: String, pairingCode: String) {
        disconnect()
        onStatusChange("Connecting...")
        val request = Request.Builder().url(wsUrl).build()
        socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val reg = JSONObject().apply {
                    put("type", "register_agent")
                    put("pairingCode", pairingCode.trim().uppercase())
                    put("deviceId", deviceId)
                    put("name", "${Build.MANUFACTURER} ${Build.MODEL}")
                    put("platform", "android")
                    put("capabilities", JSONArray(listOf(
                        "open_app", "media_control", "flashlight_toggle",
                        "set_alarm", "read_calendar", "open_navigation", "share_file", "get_stats"
                    )))
                    put("telemetry", executor.collectTelemetry())
                }
                webSocket.send(reg.toString())
                onStatusChange("Connected (${pairingCode.uppercase()})")
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val msg = JSONObject(text)
                when (msg.optString("type")) {
                    "execute_command" -> {
                        val cmd = msg.optString("command")
                        val args = msg.optJSONObject("args") ?: JSONObject()
                        val res = executor.execute(cmd, args)
                        res.put("type", "command_result")
                        res.put("requestId", msg.optString("requestId"))
                        res.put("deviceId", deviceId)
                        res.put("platform", "android")
                        res.put("command", cmd)
                        webSocket.send(res.toString())
                    }
                    "emergency_stop" -> onStatusChange("Emergency Stop Active")
                    "auth_error" -> onStatusChange("Invalid Pairing Code")
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                onStatusChange("Disconnected")
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                onStatusChange("Error: ${t.message ?: "Connection failed"}")
            }
        })
    }

    fun sendVoiceToPc(text: String) {
        val payload = JSONObject().apply {
            put("type", "voice_relay")
            put("deviceId", deviceId)
            put("name", Build.MODEL)
            put("text", text)
        }
        socket?.send(payload.toString())
    }

    fun disconnect() {
        socket?.close(1000, "Client closed")
        socket = null
    }
}
