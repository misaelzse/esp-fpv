package org.espdroid.app.usb;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ResultReceiver;

/**
 * Learns that the person answered the USB request. It is declared in the manifest, not registered from code, because
 * before Android 13 only that keeps other apps from calling it.
 */
public final class PermissionAnswer extends BroadcastReceiver {
    private static final String ANSWERED = "answered";

    /** What Android has to send after the answer. The task then runs on the main thread. */
    static PendingIntent then(Context context, Runnable task) {
        ResultReceiver answered = new ResultReceiver(new Handler(Looper.getMainLooper())) {
            @Override protected void onReceiveResult(int code, Bundle data) {
                task.run();
            }
        };
        Intent intent = new Intent(context, PermissionAnswer.class).putExtra(ANSWERED, answered);
        return PendingIntent.getBroadcast(context, 0, intent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        ResultReceiver answered = Build.VERSION.SDK_INT >= 33
                ? intent.getParcelableExtra(ANSWERED, ResultReceiver.class) : intent.getParcelableExtra(ANSWERED);
        if (answered != null) answered.send(0, null);
    }
}
