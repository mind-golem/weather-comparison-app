import { Cloud, CloudRain, CloudSnow, CloudSun, Sun } from 'lucide-react';

// weatherService의 getWeatherDescription이 내보내는 아이콘 이름 -> lucide 컴포넌트.
// 이름을 소비하는 곳이 둘 이상이라 한 곳에 모아둔다.
export const WEATHER_ICONS = {
    Sun,
    CloudSun,
    Cloud,
    CloudRain,
    Rain: CloudRain,
    Snow: CloudSnow
};

/**
 * @param {string} name getWeatherDescription이 반환한 아이콘 이름
 * @returns {import('react').ComponentType<{size?: number}>} 모르는 이름이면 Cloud
 */
export const resolveWeatherIcon = (name) => WEATHER_ICONS[name] || Cloud;
