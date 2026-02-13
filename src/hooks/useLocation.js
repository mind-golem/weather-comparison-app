import { useCallback } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { DEFAULT_FALLBACK_LOCATION } from '../constants/locations';

/**
 * @returns {{
 *  resolveCurrentLocation: () => Promise<{ lat:number, lon:number, locationName:string, source:'gps'|'fallback' }>;
 * }}
 */
export const useLocation = () => {
    const resolveCurrentLocation = useCallback(async () => {
        try {
            const permissionStatus = await Geolocation.checkPermissions();

            if (permissionStatus.location === 'prompt' || permissionStatus.location === 'prompt-with-rationale') {
                const requested = await Geolocation.requestPermissions();
                if (requested.location !== 'granted') {
                    throw new Error('Location permission denied by user');
                }
            } else if (permissionStatus.location === 'denied') {
                throw new Error('Location permission denied previously');
            }

            const position = await Geolocation.getCurrentPosition({
                enableHighAccuracy: true,
                timeout: 10000
            });

            const { latitude, longitude } = position.coords;
            return {
                lat: latitude,
                lon: longitude,
                locationName: `내 주변 (${latitude.toFixed(2)}, ${longitude.toFixed(2)})`,
                source: 'gps'
            };
        } catch (error) {
            console.error('Geolocation Error:', error);
            return {
                lat: DEFAULT_FALLBACK_LOCATION.lat,
                lon: DEFAULT_FALLBACK_LOCATION.lon,
                locationName: DEFAULT_FALLBACK_LOCATION.name,
                source: 'fallback'
            };
        }
    }, []);

    return { resolveCurrentLocation };
};
