package br.com.eafit.app;

import android.Manifest;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Contador de passos do aparelho (TYPE_STEP_COUNTER) para a caminhada ao vivo.
 * Conta em hardware, com a tela apagada; o valor e acumulado desde que o celular ligou.
 */
@CapacitorPlugin(
    name = "StepSensor",
    permissions = { @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }) }
)
public class StepSensorPlugin extends Plugin implements SensorEventListener {

    private static final long FLUSH_WAIT_MS = 400;

    private SensorManager manager;
    private boolean listening = false;
    private volatile long first = -1;
    private volatile long total = -1;

    @PluginMethod
    public void start(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && getPermissionState("activity") != PermissionState.GRANTED) {
            requestPermissionForAlias("activity", call, "permissionResult");
            return;
        }
        listen(call);
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        if (getPermissionState("activity") != PermissionState.GRANTED) {
            resolveStarted(call, false);
            return;
        }
        listen(call);
    }

    private synchronized void listen(PluginCall call) {
        if (listening) {
            resolveStarted(call, true);
            return;
        }
        manager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        Sensor sensor = manager == null ? null : manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (sensor == null) {
            resolveStarted(call, false);
            return;
        }
        first = -1;
        total = -1;
        listening = manager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL);
        resolveStarted(call, listening);
    }

    private void resolveStarted(PluginCall call, boolean started) {
        JSObject out = new JSObject();
        out.put("started", started);
        call.resolve(out);
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (!listening) {
            call.resolve(new JSObject());
            return;
        }
        // Entrega o que o sensor guardou em lote antes de responder.
        manager.flush(this);
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            JSObject out = new JSObject();
            if (total >= 0) {
                out.put("first", first);
                out.put("total", total);
            }
            call.resolve(out);
        }, FLUSH_WAIT_MS);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        unlisten();
        call.resolve();
    }

    private synchronized void unlisten() {
        if (manager != null && listening) manager.unregisterListener(this);
        listening = false;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        long value = (long) event.values[0];
        if (first < 0) first = value;
        total = value;
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    @Override
    protected void handleOnDestroy() {
        unlisten();
    }
}
