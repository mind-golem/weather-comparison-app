export const formatKoreanRelativeTime = (isoString) => {
    if (!isoString) return '업데이트 시간 없음';
    const then = new Date(isoString).getTime();
    if (Number.isNaN(then)) return '업데이트 시간 없음';

    const diffMs = Date.now() - then;
    const diffMin = Math.max(0, Math.floor(diffMs / 60000));
    if (diffMin < 1) return '방금 전';
    if (diffMin < 60) return `${diffMin}분 전`;

    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour}시간 전`;

    const diffDay = Math.floor(diffHour / 24);
    return `${diffDay}일 전`;
};

export const formatKoreanClock = (isoString) => {
    if (!isoString) return '--:--';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '--:--';
    return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
};
