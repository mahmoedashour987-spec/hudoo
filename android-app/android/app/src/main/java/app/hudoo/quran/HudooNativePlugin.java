package app.hudoo.quran;

import android.content.Context;
import android.content.Intent;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;

/** حاجات النظام اللي محتاجينها في تطبيق هدوء: الأذان في وقته، البوصلة، ومشاركة صورة الآية */
@CapacitorPlugin(name = "HudooNative")
public class HudooNativePlugin extends Plugin implements SensorEventListener {

    private SensorManager sensorManager;
    private Sensor rotationSensor;
    private final float[] rotationMatrix = new float[9];
    private final float[] orientation = new float[3];
    private double smooth = Double.NaN;
    private float declination = 0f;
    private boolean headingRunning = false;

    /* ---------- الأذان في وقته: إعدادات البطارية والتطبيق ---------- */

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        Context ctx = getContext();
        boolean ignoring = false;
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) ignoring = pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        } catch (Exception e) {
            // نرجّع false ونخلي الواجهة تعرض زر الإعفاء
        }
        JSObject ret = new JSObject();
        ret.put("ignoring", ignoring);
        call.resolve(ret);
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            i.setData(Uri.parse("package:" + ctx.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i2 = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                i2.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i2);
            } catch (Exception e2) {
                call.reject("no_settings");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.parse("package:" + ctx.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("no_settings");
        }
    }

    /* ---------- البوصلة: حسّاس الاتجاه من النظام ---------- */
    // rotation vector بيدّي اتجاه الموبايل بالنسبة للشمال المغناطيسي، وبنصحّحه للشمال
    // الحقيقي بالانحراف المغناطيسي بتاع مكان المستخدم، وبنمهّده عشان الإبرة تستقر

    @PluginMethod
    public void startHeading(PluginCall call) {
        Double lat = call.getDouble("lat");
        Double lon = call.getDouble("lon");
        if (lat != null && lon != null && !(lat == 0d && lon == 0d)) {
            try {
                GeomagneticField gf = new GeomagneticField(
                        lat.floatValue(), lon.floatValue(), 0f, System.currentTimeMillis());
                declination = gf.getDeclination();
            } catch (Exception e) {
                declination = 0f;
            }
        }
        if (sensorManager == null) {
            sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        }
        if (rotationSensor == null && sensorManager != null) {
            rotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
            if (rotationSensor == null) {
                rotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
            }
        }
        if (sensorManager == null || rotationSensor == null) {
            call.reject("no_sensor");
            return;
        }
        if (!headingRunning) {
            smooth = Double.NaN;
            sensorManager.registerListener(this, rotationSensor, SensorManager.SENSOR_DELAY_UI);
            headingRunning = true;
        }
        JSObject ret = new JSObject();
        ret.put("declination", declination);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopHeading(PluginCall call) {
        stopHeadingInternal();
        call.resolve();
    }

    private void stopHeadingInternal() {
        if (sensorManager != null && headingRunning) {
            try {
                sensorManager.unregisterListener(this);
            } catch (Exception e) {
                // الحسّاس مش مسجّل، مفيش حاجة نعملها
            }
        }
        headingRunning = false;
        smooth = Double.NaN;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        int type = event.sensor.getType();
        if (type != Sensor.TYPE_ROTATION_VECTOR && type != Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR) return;
        try {
            SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values);
            SensorManager.getOrientation(rotationMatrix, orientation);
            double magnetic = (Math.toDegrees(orientation[0]) + 360.0) % 360.0;
            double deg = (magnetic + declination + 360.0) % 360.0;   // الشمال الحقيقي
            if (Double.isNaN(smooth)) {
                smooth = deg;
            } else {
                double diff = ((deg - smooth + 540.0) % 360.0) - 180.0;
                double k = Math.abs(diff) > 25 ? 0.5 : Math.abs(diff) > 6 ? 0.28 : 0.12;
                smooth = (smooth + diff * k + 360.0) % 360.0;
            }
            JSObject ret = new JSObject();
            ret.put("heading", smooth);
            ret.put("raw", deg);
            ret.put("accuracy", accuracyWord(event.accuracy));
            notifyListeners("heading", ret);
        } catch (Exception e) {
            // قراءة تالفة، نستنى اللي بعدها
        }
    }

    private String accuracyWord(int a) {
        switch (a) {
            case SensorManager.SENSOR_STATUS_ACCURACY_HIGH:
                return "high";
            case SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM:
                return "medium";
            case SensorManager.SENSOR_STATUS_ACCURACY_LOW:
                return "low";
            default:
                return "unreliable";
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // مش محتاجينها، الدقة بتيجي مع كل قراءة
    }

    @Override
    protected void handleOnPause() {
        stopHeadingInternal();
        super.handleOnPause();
    }

    /* ---------- مشاركة صورة الآية من النظام ---------- */

    @PluginMethod
    public void shareImage(PluginCall call) {
        String b64 = call.getString("base64");
        String name = call.getString("filename", "hudoo.png");
        if (b64 == null || b64.isEmpty()) {
            call.reject("no_image");
            return;
        }
        try {
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "share");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("no_dir");
                return;
            }
            File f = new File(dir, name);
            FileOutputStream out = new FileOutputStream(f);
            out.write(data);
            out.close();

            Uri uri = FileProvider.getUriForFile(
                    getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(send, "مشاركة صورة الآية");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("share_failed");
        }
    }
}
