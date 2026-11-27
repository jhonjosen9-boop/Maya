package com.novaai.companion

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.view.KeyEvent
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

class DeviceCommandExecutor(private val context: Context) {
    private var torchEnabled = false

    fun collectTelemetry(): JSONObject {
        val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        val pct = if (level >= 0 && scale > 0) (level * 100) / scale else 100

        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val activeNet = cm.activeNetwork
        val caps = cm.getNetworkCapabilities(activeNet)
        val netType = when {
            caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true -> "Wi-Fi"
            caps?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true -> "Cellular"
            else -> "Offline"
        }

        return JSONObject().apply {
            put("batteryPercent", pct)
            put("batteryCharging", charging)
            put("networkOnline", caps != null)
            put("networkType", netType)
            put("flashlightOn", torchEnabled)
            put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}")
        }
    }

    fun execute(command: String, args: JSONObject): JSONObject {
        val value = args.optString("value", args.optString("appName", "")).trim()
        return when (command) {
            "get_stats" -> JSONObject().put("ok", true).put("result", collectTelemetry())

            "open_app" -> {
                val pm = context.packageManager
                val apps = pm.getInstalledApplications(PackageManager.GET_META_DATA)
                val match = apps.firstOrNull {
                    pm.getApplicationLabel(it).toString().contains(value, ignoreCase = true) ||
                        it.packageName.equals(value, ignoreCase = true)
                }
                val launchIntent = match?.let { pm.getLaunchIntentForPackage(it.packageName) }
                if (launchIntent != null) {
                    launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    context.startActivity(launchIntent)
                    JSONObject().put("ok", true).put("message", "Opened ${pm.getApplicationLabel(match)}")
                } else {
                    JSONObject().put("ok", false).put("error", "App '$value' not installed.")
                }
            }

            "media_control" -> {
                val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                val code = when (value.lowercase()) {
                    "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
                    "previous", "prev" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
                    "pause", "stop" -> KeyEvent.KEYCODE_MEDIA_PAUSE
                    else -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                }
                am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
                am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
                JSONObject().put("ok", true).put("message", "Media control: $value")
            }

            "flashlight_toggle" -> {
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    return JSONObject().put("ok", false).put("error", "Camera permission required for flashlight.")
                }
                val cameraMgr = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
                val camId = cameraMgr.cameraIdList.firstOrNull()
                if (camId != null) {
                    torchEnabled = !torchEnabled
                    cameraMgr.setTorchMode(camId, torchEnabled)
                    JSONObject().put("ok", true).put("message", "Flashlight ${if (torchEnabled) "ON" else "OFF"}")
                } else {
                    JSONObject().put("ok", false).put("error", "No camera flash unit found.")
                }
            }

            "set_alarm" -> {
                val hour = args.optInt("hour", 8)
                val minute = args.optInt("minute", 0)
                val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
                    putExtra(AlarmClock.EXTRA_HOUR, hour)
                    putExtra(AlarmClock.EXTRA_MINUTES, minute)
                    putExtra(AlarmClock.EXTRA_MESSAGE, value.ifEmpty { "Nova AI Reminder" })
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                JSONObject().put("ok", true).put("message", "Alarm prepared for $hour:$minute")
            }

            "read_calendar" -> {
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED) {
                    return JSONObject().put("ok", false).put("error", "Calendar permission required.")
                }
                val events = JSONArray()
                val cursor = context.contentResolver.query(
                    CalendarContract.Events.CONTENT_URI,
                    arrayOf(CalendarContract.Events.TITLE, CalendarContract.Events.DTSTART),
                    null,
                    null,
                    "${CalendarContract.Events.DTSTART} ASC"
                )
                cursor?.use {
                    var count = 0
                    while (it.moveToNext() && count < 8) {
                        events.put(JSONObject().put("title", it.getString(0)).put("start", it.getLong(1)))
                        count++
                    }
                }
                JSONObject().put("ok", true).put("result", JSONObject().put("events", events))
            }

            "open_navigation" -> {
                val navUri = Uri.parse("google.navigation:q=${Uri.encode(value)}")
                val intent = Intent(Intent.ACTION_VIEW, navUri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                JSONObject().put("ok", true).put("message", "Launched navigation to $value")
            }

            "share_file" -> {
                val share = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, value)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                val chooser = Intent.createChooser(share, "Share via Nova AI").apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(chooser)
                JSONObject().put("ok", true).put("message", "Opened Android share sheet")
            }

            else -> JSONObject().put("ok", false).put("error", "Unsupported Android command: $command")
        }
    }
}
