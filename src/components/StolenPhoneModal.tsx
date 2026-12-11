import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  MapPin,
  PhoneCall,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import rawContactsData from '../data/contacts.json';
import { EmergencyContact, EmergencyContactsMap } from '../types/graph';

const contactsData: Record<keyof EmergencyContactsMap, EmergencyContact> = rawContactsData;

export const ANDROID_FIND_URL = 'https://www.google.com/android/find';
export const IPHONE_FIND_URL = 'https://www.icloud.com/find';
export const GEOLOCATION_TIMEOUT_MS = 10000;
export const LOCATION_FETCH_DELAY_MS = 4000;

type GeoState =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'success'; latNum: number; lonNum: number; lat: string; lon: string; accuracyM: number }
  | { status: 'error'; message: string };

type MapLoadState = 'idle' | 'loading' | 'ready' | 'error';

interface StolenPhoneModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenEmergencyCard: () => void;
  isOfflineDemo?: boolean;
}

export const StolenPhoneModal: React.FC<StolenPhoneModalProps> = ({
  isOpen,
  onClose,
  onOpenEmergencyCard,
  isOfflineDemo = false,
}) => {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [geoState, setGeoState] = useState<GeoState>({ status: 'idle' });
  const [mapLoadState, setMapLoadState] = useState<MapLoadState>('idle');
  const phoneInputId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const isOpenRef = useRef(isOpen);
  const geoRequestIdRef = useRef(0);
  const geoDelayTimerRef = useRef<number | null>(null);

  isOpenRef.current = isOpen;

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      openerRef.current = document.activeElement as HTMLElement | null;
      wasOpenRef.current = true;

      requestAnimationFrame(() => {
        const container = dialogRef.current;
        if (!container) return;
        const firstFocusable = container.querySelector<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (firstFocusable) {
          firstFocusable.focus();
        } else {
          container.focus();
        }
      });
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      // Clear temporary inputs/location and invalidate any pending geolocation callback or timer
      geoRequestIdRef.current += 1;
      if (geoDelayTimerRef.current !== null) {
        window.clearTimeout(geoDelayTimerRef.current);
        geoDelayTimerRef.current = null;
      }
      setPhoneNumber('');
      setGeoState({ status: 'idle' });
      setMapLoadState('idle');

      const opener = openerRef.current;
      openerRef.current = null;
      const fallbackBtn = document.querySelector<HTMLElement>(
        '[data-attack-button="phone_stolen"]'
      );
      const target =
        fallbackBtn && fallbackBtn.offsetParent !== null
          ? fallbackBtn
          : opener && opener.isConnected
          ? opener
          : null;
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !container.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !container.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen, onClose]);

  const handleRequestDeviceLocation = () => {
    if (geoState.status === 'locating') return;

    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    if (!geo || typeof geo.getCurrentPosition !== 'function') {
      setGeoState({
        status: 'error',
        message: 'Location is not supported in this browser.',
      });
      return;
    }

    const reqId = geoRequestIdRef.current + 1;
    geoRequestIdRef.current = reqId;
    if (geoDelayTimerRef.current !== null) {
      window.clearTimeout(geoDelayTimerRef.current);
      geoDelayTimerRef.current = null;
    }
    const startedAt = Date.now();
    setGeoState({ status: 'locating' });

    const scheduleGeoUpdate = (nextFn: () => void) => {
      const remaining = Math.max(0, LOCATION_FETCH_DELAY_MS - (Date.now() - startedAt));
      geoDelayTimerRef.current = window.setTimeout(() => {
        geoDelayTimerRef.current = null;
        if (!isOpenRef.current || geoRequestIdRef.current !== reqId) return;
        nextFn();
      }, remaining);
    };

    geo.getCurrentPosition(
      (position) => {
        if (!isOpenRef.current || geoRequestIdRef.current !== reqId) return;
        const latNum = Number(position.coords.latitude);
        const lonNum = Number(position.coords.longitude);
        const lat = latNum.toFixed(3);
        const lon = lonNum.toFixed(3);
        const accuracyM = Math.round(Number(position.coords.accuracy) || 0);
        scheduleGeoUpdate(() => {
          setMapLoadState(isOfflineDemo ? 'idle' : 'loading');
          setGeoState({ status: 'success', latNum, lonNum, lat, lon, accuracyM });
        });
      },
      (err) => {
        if (!isOpenRef.current || geoRequestIdRef.current !== reqId) return;
        scheduleGeoUpdate(() => {
          if (err && err.code === 1) {
            setGeoState({
              status: 'error',
              message: 'Location permission denied. You can allow access in your browser if you want to try again.',
            });
          } else if (err && err.code === 3) {
            setGeoState({
              status: 'error',
              message: 'Location request timed out. You can try again.',
            });
          } else {
            setGeoState({
              status: 'error',
              message: 'Position is unavailable on this device right now.',
            });
          }
        });
      },
      {
        enableHighAccuracy: false,
        timeout: GEOLOCATION_TIMEOUT_MS,
        maximumAge: 60000,
      }
    );
  };

  // Mount Leaflet map only after explicit online geolocation success; zero tiles in offline mode
  useEffect(() => {
    if (!isOpen || isOfflineDemo || geoState.status !== 'success') return;
    if (typeof window === 'undefined' || !mapContainerRef.current) return;

    let cancelled = false;
    let mapInstance: import('leaflet').Map | null = null;
    let loadedTiles = 0;
    let errorTiles = 0;
    const container = mapContainerRef.current;

    const loadErrorTimer = window.setTimeout(() => {
      if (!cancelled && loadedTiles === 0) {
        setMapLoadState('error');
      }
    }, 6000);

    import('leaflet')
      .then((Lmod) => {
        if (cancelled || !isOpenRef.current || !container) return;
        const L = Lmod.default ?? Lmod;
        mapInstance = L.map(container, {
          center: [geoState.latNum, geoState.lonNum],
          zoom: 16,
          scrollWheelZoom: false,
        });

        const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors',
          referrerPolicy: 'strict-origin-when-cross-origin',
        } as unknown as import('leaflet').TileLayerOptions);

        tileLayer.on('tileload', () => {
          loadedTiles += 1;
          if (!cancelled) {
            setMapLoadState('ready');
          }
        });

        tileLayer.on('tileerror', () => {
          errorTiles += 1;
          if (!cancelled && loadedTiles === 0 && errorTiles >= 2) {
            setMapLoadState('error');
          }
        });

        tileLayer.addTo(mapInstance);

        L.circle([geoState.latNum, geoState.lonNum], {
          radius: Math.max(25, Math.min(geoState.accuracyM, 2000)),
          color: '#0F6E8C',
          fillColor: '#0F6E8C',
          fillOpacity: 0.14,
          weight: 2,
        }).addTo(mapInstance);

        const pinIcon = L.divIcon({
          className: 'domino-leaflet-pin',
          iconSize: [28, 36],
          iconAnchor: [14, 34],
          html:
            '<span data-stolen-map-marker="true" style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#D94E41;border:3px solid #FFFFFF;box-shadow:0 3px 8px rgba(0,0,0,0.35);">' +
            '<span style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></span>' +
            '</span>',
        });

        L.marker([geoState.latNum, geoState.lonNum], { icon: pinIcon }).addTo(mapInstance);
      })
      .catch(() => {
        if (!cancelled) {
          setMapLoadState('error');
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(loadErrorTimer);
      if (mapInstance) {
        mapInstance.remove();
        mapInstance = null;
      }
    };
  }, [isOpen, isOfflineDemo, geoState]);

  if (!isOpen) return null;

  const sancharSaathiUrl = contactsData.phone_block_portal.value;
  const helplineNumber = contactsData.national_cybercrime_helpline.value;
  const cybercrimePortalUrl = contactsData.cybercrime_portal.value;

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-[#1B2540]/40 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="stolen-phone-modal-title"
        data-stolen-phone-modal="true"
        tabIndex={-1}
        className="emergency-modal-panel relative w-full max-w-2xl max-h-[calc(100dvh-32px)] flex flex-col rounded-2xl border border-[#E6DFD5] bg-[#FAF7F2] text-[#1B2540] shadow-xl overflow-hidden outline-none"
      >
        {/* Fixed Header (always visible while body scrolls) */}
        <div className="p-4 sm:p-5 border-b border-[#E6DFD5] flex items-center justify-between gap-2 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FEF0EE] border border-[#F2B5AE] flex items-center justify-center text-[#9E2118] shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="stolen-phone-modal-title"
                className="font-display font-bold text-lg text-[#1B2540] leading-snug"
              >
                What to do if your phone is stolen
              </h2>
              <p className="text-sm text-[#4B5568]">
                Offline recovery steps. Links open external portals only when clicked.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close stolen phone guide"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-[#1B2540] border border-[#D3C9BC] hover:bg-[#FAF7F2] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          data-stolen-scroll-body="true"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4"
        >
          {/* Optional phone number note + real current-device geolocation action */}
          <div className="coach-card p-4 space-y-3 bg-white">
            <div className="space-y-1.5">
              <label
                htmlFor={phoneInputId}
                className="block font-display font-bold text-sm text-[#1B2540]"
              >
                Your lost phone number (optional)
              </label>
              <input
                id={phoneInputId}
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                autoComplete="off"
                className="w-full px-3 py-2 rounded-xl border border-[#D3C9BC] bg-[#FAF7F2] text-sm text-[#1B2540]"
              />
            </div>

            <div className="pt-1 border-t border-[#E6DFD5] space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-stolen-geo-btn="true"
                  onClick={handleRequestDeviceLocation}
                  disabled={geoState.status === 'locating'}
                  className="coach-btn min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-bold border border-[#A8D4E2] bg-[#E8F4F8] hover:bg-[#D8ECF3] text-[#0F6E8C] disabled:opacity-60 cursor-pointer shrink-0"
                >
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span>
                    {isOfflineDemo ? 'Show this device’s location' : 'Show this device on a map'}
                  </span>
                </button>
                <p className="text-sm text-[#4B5568] leading-snug">
                  {isOfflineDemo
                    ? 'Offline mode: shows current coordinates locally without loading any external map.'
                    : 'Uses OpenStreetMap. Loading the map shares this device’s approximate area with OpenStreetMap.'}
                </p>
              </div>

              {geoState.status === 'locating' && (
                <p
                  data-stolen-geo-status="locating"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F6E8C]"
                >
                  <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" aria-hidden="true" />
                  <span>Fetching the location…</span>
                </p>
              )}

              {geoState.status === 'success' && (
                <div
                  data-stolen-geo-status="success"
                  className="rounded-xl border border-[#A8D4E2] bg-[#E8F4F8] p-3 text-sm text-[#1B2540] space-y-2.5"
                >
                  {!isOfflineDemo && (
                    <div className="space-y-1.5">
                      <div
                        ref={mapContainerRef}
                        data-stolen-map-container="true"
                        data-stolen-map-state={mapLoadState}
                        aria-label="Map showing this device’s approximate location"
                        className="w-full h-56 sm:h-64 rounded-xl overflow-hidden border border-[#A8D4E2] bg-[#DCEEF5] relative z-0"
                      />
                      {mapLoadState === 'loading' && (
                        <p className="text-sm font-semibold text-[#0F6E8C]">
                          Loading OpenStreetMap view…
                        </p>
                      )}
                      {mapLoadState === 'error' && (
                        <p
                          data-stolen-map-error="true"
                          className="rounded-lg border border-[#EDC678] bg-[#FEF6E6] px-3 py-2 text-sm font-semibold text-[#7A4B00]"
                        >
                          Map preview from OpenStreetMap could not load right now. Approximate coordinates remain below.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-0.5">
                    <div className="font-bold">This device&rsquo;s approximate location</div>
                    <div className="font-numeric">
                      Latitude {geoState.lat}, Longitude {geoState.lon} (accuracy about {geoState.accuracyM} m)
                    </div>
                    {!isOfflineDemo && (
                      <div className="text-sm text-[#4B5568]">
                        Map tiles © OpenStreetMap contributors
                      </div>
                    )}
                  </div>
                </div>
              )}

              {geoState.status === 'error' && (
                <p
                  data-stolen-geo-status="error"
                  className="rounded-xl border border-[#EDC678] bg-[#FEF6E6] p-2.5 text-sm text-[#7A4B00] font-semibold"
                >
                  {geoState.message}
                </p>
              )}
            </div>
          </div>

          {/* 1. Device recovery (Android & iPhone) */}
          <div className="coach-card p-4 space-y-3 bg-white">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#0F6E8C] shrink-0" />
              <h3 className="font-display font-bold text-base text-[#1B2540]">
                1. Lock and erase your phone from another device
              </h3>
            </div>
            <p className="text-sm text-[#4B5568] leading-relaxed">
              Act straight away on a trusted laptop or family member&apos;s phone so someone cannot stay signed in or read reset codes.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-[#E6DFD5] bg-[#FAF7F2] p-3 space-y-2">
                <div className="font-display font-bold text-[#1B2540]">Android phones</div>
                <p className="text-sm text-[#4B5568] leading-relaxed">
                  Sign in with your Google Account to lock the screen with a PIN, show a contact message, or erase the phone remotely.
                </p>
                <a
                  href={ANDROID_FIND_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0F6E8C] hover:underline"
                >
                  <span>Open Google Find My Device</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>

              <div className="rounded-xl border border-[#E6DFD5] bg-[#FAF7F2] p-3 space-y-2">
                <div className="font-display font-bold text-[#1B2540]">iPhone (Apple)</div>
                <p className="text-sm text-[#4B5568] leading-relaxed">
                  Sign in with your Apple Account to turn on Lost Mode, lock Apple Pay cards, or erase the iPhone remotely.
                </p>
                <a
                  href={IPHONE_FIND_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0F6E8C] hover:underline"
                >
                  <span>Open iCloud Find</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>
            </div>
          </div>

          {/* 2. SIM & Sanchar Saathi IMEI blocking */}
          <div className="coach-card p-4 space-y-2.5 bg-white">
            <h3 className="font-display font-bold text-base text-[#1B2540]">
              2. Suspend your SIM and block the IMEI (India)
            </h3>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm text-[#1B2540] leading-relaxed">
              <li>
                Call your telecom operator from an alternate phone to suspend and replace your SIM card straight away.
              </li>
              <li>
                File a police complaint (lost article or FIR) and keep a copy of the report number.
              </li>
              <li>
                Submit an IMEI block request through India&apos;s Sanchar Saathi (CEIR) portal using your phone&apos;s 15-digit IMEI from the box or invoice once your replacement SIM receives OTPs.
              </li>
            </ol>
            <div className="pt-1">
              <a
                href={sancharSaathiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0F6E8C] hover:underline"
              >
                <span>Open Sanchar Saathi ({sancharSaathiUrl})</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          </div>

          {/* 3. Call 1930 for financial fraud */}
          <div className="coach-card p-4 space-y-2.5 border-[#F2B5AE] bg-[#FEF0EE]">
            <div className="flex items-center gap-2 text-[#9E2118]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <h3 className="font-display font-bold text-base">
                3. Call {helplineNumber} straight away for financial fraud
              </h3>
            </div>
            <p className="text-sm text-[#1B2540] leading-relaxed font-semibold">
              If money has left any bank, UPI, or wallet account — or you spot unauthorised transfers or OTP activity — call{' '}
              <span className="font-bold text-[#9E2118]">{helplineNumber}</span> and your bank straight away. A fast report gives the best chance to freeze the transfer.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1 text-sm">
              <a
                href={cybercrimePortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-[#9E2118] hover:underline"
              >
                <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                <span>Report online at {cybercrimePortalUrl}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          </div>

          {/* 4. Action row to inspect model or open full emergency card */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="coach-btn px-4 py-2 text-sm font-bold bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] border border-[#0B566E] text-white shadow-sm cursor-pointer"
            >
              See Stolen phone model result
            </button>
            <button
              type="button"
              onClick={onOpenEmergencyCard}
              className="coach-btn px-4 py-2 text-sm font-bold border border-[#D3C9BC] bg-white hover:bg-[#FAF7F2] text-[#1B2540] cursor-pointer"
            >
              Open full emergency card
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
