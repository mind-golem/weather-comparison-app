import { useEffect, useRef } from 'react';
import { MapPin, X } from 'lucide-react';
import { LOCATIONS } from '../constants/locations';

const FOCUSABLE_SELECTOR = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

const trapFocus = (event, container) => {
    if (event.key !== 'Tab') return;
    const focusables = [...container.querySelectorAll(FOCUSABLE_SELECTOR)];
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
        return;
    }

    if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
};

const LocationModal = ({ isOpen, onClose, onSelectCurrentLocation, onSelectCity }) => {
    const dialogRef = useRef(null);
    const triggerRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return undefined;
        triggerRef.current = document.activeElement;
        const dialog = dialogRef.current;
        const firstFocusable = dialog?.querySelector(FOCUSABLE_SELECTOR);
        firstFocusable?.focus();

        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
                return;
            }
            if (dialog) trapFocus(event, dialog);
        };

        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            if (triggerRef.current instanceof HTMLElement) {
                triggerRef.current.focus();
            }
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div
                className="modal-content"
                role="dialog"
                aria-modal="true"
                aria-labelledby="location-modal-title"
                ref={dialogRef}
                onClick={(event) => event.stopPropagation()}
            >
                <div className="modal-header">
                    <h3 id="location-modal-title">지역 선택</h3>
                    <button onClick={onClose} className="close-btn" aria-label="지역 선택 닫기">
                        <X size={20} color="white" />
                    </button>
                </div>
                <div className="location-grid">
                    <button className="location-btn current-loc" onClick={onSelectCurrentLocation}>
                        <MapPin size={16} /> 내 위치 찾기
                    </button>
                    {LOCATIONS.map((loc) => (
                        <button key={loc.name} className="location-btn" onClick={() => onSelectCity(loc)}>
                            {loc.name}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default LocationModal;
