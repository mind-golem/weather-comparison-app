package com.korea.weather;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * 위젯은 30분 주기로만 다시 그린다. 그 사이에 앱이 날씨를 갱신하면 위젯은 옛 값을 보여준다.
     * 앱을 벗어나는 순간 한 번 밀어주면, 앱을 보고 홈 화면으로 돌아왔을 때 값이 맞는다.
     */
    @Override
    public void onPause() {
        super.onPause();
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        ComponentName widget = new ComponentName(this, WeatherWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(widget);
        if (ids.length == 0) return;
        Intent update = new Intent(this, WeatherWidgetProvider.class)
            .setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        sendBroadcast(update);
    }
}
