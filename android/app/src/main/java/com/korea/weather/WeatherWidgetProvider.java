package com.korea.weather;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/**
 * 앱이 SharedPreferences에 남긴 요약을 읽어 그린다.
 * 네트워크를 직접 부르지 않는다 — 값은 앱이 갱신할 때만 새로워진다.
 */
public class WeatherWidgetProvider extends AppWidgetProvider {

    // @capacitor/preferences 가 쓰는 기본 그룹 이름
    private static final String PREFS_NAME = "CapacitorStorage";
    private static final String SUMMARY_KEY = "widgetSummary";
    private static final long STALE_AFTER_MS = 6L * 60L * 60L * 1000L;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        RemoteViews views = buildViews(context);
        for (int id : widgetIds) {
            manager.updateAppWidget(id, views);
        }
    }

    private RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_weather);

        Intent open = new Intent(context, MainActivity.class);
        PendingIntent pending = PendingIntent.getActivity(
            context,
            0,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, pending);

        String raw = context
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(SUMMARY_KEY, null);
        if (raw == null) {
            return showEmpty(views);
        }

        try {
            JSONObject summary = new JSONObject(raw);

            if (summary.isNull("temp") || summary.isNull("icon")
                || summary.isNull("condition") || summary.isNull("place")) {
                // 필수 필드 누락 — 빈 상태로 떨어진다 (규칙: 값 없음 / 파싱 실패 / 필드 누락 모두 동일 처리).
                return showEmpty(views);
            }

            long updatedAt = summary.optLong("updatedAt", 0L);
            long age = System.currentTimeMillis() - updatedAt;
            boolean stale = updatedAt <= 0L || age > STALE_AFTER_MS;
            int textColor = context.getColor(stale ? R.color.widget_text_dim : R.color.widget_text);

            views.setViewVisibility(R.id.widget_empty, View.GONE);
            views.setViewVisibility(R.id.widget_content, View.VISIBLE);

            views.setTextViewText(R.id.widget_temp, summary.optInt("temp") + "°");
            views.setTextColor(R.id.widget_temp, textColor);

            views.setTextViewText(R.id.widget_head, headLine(summary));
            views.setTextColor(R.id.widget_head, textColor);

            views.setTextViewText(R.id.widget_age, relativeTime(age));
            views.setTextColor(R.id.widget_age, context.getColor(R.color.widget_text_dim));

            views.setTextViewText(R.id.widget_detail, detailLine(summary));
            views.setTextColor(R.id.widget_detail, textColor);

            return views;
        } catch (Exception e) {
            // 위젯은 부가물이다. 깨진 값이 있어도 죽지 않고 안내 문구로 떨어진다.
            return showEmpty(views);
        }
    }

    private RemoteViews showEmpty(RemoteViews views) {
        views.setViewVisibility(R.id.widget_content, View.GONE);
        views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
        return views;
    }

    private static String headLine(JSONObject summary) {
        StringBuilder head = new StringBuilder();
        head.append(emojiFor(summary.optString("icon", "Cloud")));
        String condition = summary.optString("condition", "");
        if (!condition.isEmpty()) {
            head.append(' ').append(condition);
        }
        String place = summary.optString("place", "");
        if (!place.isEmpty()) {
            head.append(" · ").append(place);
        }
        return head.toString();
    }

    private static String detailLine(JSONObject summary) {
        StringBuilder detail = new StringBuilder();

        boolean hasToday = !summary.isNull("tempMax") && !summary.isNull("tempMin");
        boolean hasYesterday = !summary.isNull("yesterdayMax") && !summary.isNull("yesterdayMin");

        if (hasToday) {
            // 어제 범위가 있으면 하루 전체를 비교한다 — 현재 시각 한 점짜리 델타보다 낫다.
            detail.append("↑").append(summary.optInt("tempMax"));
            if (hasYesterday) {
                detail.append(" (어제 ").append(summary.optInt("yesterdayMax")).append(')');
            }
            detail.append("  ↓").append(summary.optInt("tempMin"));
            if (hasYesterday) {
                detail.append(" (어제 ").append(summary.optInt("yesterdayMin")).append(')');
            }
        }

        // 어제 범위를 못 쓰는 때만 현재 시각 델타로 돌아간다. 둘 다 넣으면 한 줄이 잘린다.
        if (!hasYesterday && !summary.isNull("delta")) {
            if (detail.length() > 0) detail.append("   ");
            int delta = summary.optInt("delta");
            if (delta > 0) {
                detail.append("어제보다 ").append(delta).append("° 높음");
            } else if (delta < 0) {
                detail.append("어제보다 ").append(-delta).append("° 낮음");
            } else {
                detail.append("어제와 같음");
            }
        }

        if (!summary.isNull("prob")) {
            if (detail.length() > 0) detail.append("   ");
            detail.append("☔ ").append(summary.optInt("prob")).append("%");
        }

        return detail.toString();
    }

    /** 앱이 저장한 값은 문자열이라 30분 뒤에도 그대로다. 나이는 매번 여기서 계산한다. */
    private static String relativeTime(long ageMs) {
        if (ageMs < 0L) return "방금";
        long minutes = ageMs / 60000L;
        if (minutes < 10L) return "방금";
        if (minutes < 60L) return minutes + "분 전";
        long hours = minutes / 60L;
        if (hours < 24L) return hours + "시간 전";
        long days = hours / 24L;
        if (days < 2L) return "어제";
        return days + "일 전";
    }

    /** weatherService의 getWeatherDescription이 내보내는 아이콘 이름을 이모지로 옮긴다. */
    private static String emojiFor(String icon) {
        switch (icon) {
            case "Sun":
                return "☀️";
            case "CloudSun":
                return "⛅";
            case "CloudRain":
            case "Rain":
                return "🌧️";
            case "Snow":
                return "🌨️";
            case "Cloud":
            default:
                return "☁️";
        }
    }
}
