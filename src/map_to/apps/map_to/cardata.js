'use strict';
/**
 * cardata.js - the values drawn over the map. Broadcasts only, read-only, and no demo values: what the car did not
 * send is null. The speed is also re-read every half second, so a car standing still keeps it fresh and a signal that
 * stops is noticed (speedFresh), whatever the car notifies.
 */
const isNum = (v) => typeof v === 'number' && isFinite(v);
const SPEED_POLL_MS = 500, SPEED_STALE_MS = 2000;
const GEARS = { G1: 1, G2: 2, G3: 3, G4: 4, G5: 5, G6: 6, G7: 7, G8: 8 };
const STAGES = { P: 'P', R: 'R', N: 'N', D: 'D', 1: 'P', 2: 'R', 3: 'N', 4: 'D' };
const PROGRAMS = { S: 'S', M: 'M', D: 'D', SPORT: 'S', MANUAL: 'M', 1: 'D', 2: 'S', 3: 'M' };
const temp = (raw) => (isNum(raw) && raw < 255 ? raw - 48 : null);

class CarData {
    constructor() { this.v = {}; this.speedAt = -Infinity; this.rpmAt = -Infinity; }

    /** The handlers by interface, for ctx.signals.watch. */
    handlers(now) {
        const v = this.v, clock = now || Date.now;
        return {
            'de.bmw.infotainment.vehicle.Vehicle2': {
                statusCarSpeed2: (m) => { const raw = m && m.speedVehicleCentreOfGravity; if (isNum(raw) && raw < 65535) { v.speed = raw * 0.015625; this.speedAt = clock(); } },
            },
            'de.bmw.infrastructure.VehicleInformation': {
                statusGearboxDrive: (m) => {
                    if (!m) return;
                    const g = m.statusActualGearDrive, s = STAGES[m.statusActualStageDrive];
                    if (s) v.stage = s;
                    v.gear = isNum(g) ? (g >= 3 && g <= 12 ? g - 2 : null) : GEARS[g] || null;
                },
                DataPowerTrain2: (m) => {
                    const x = m && m.statusGearSelectionDrive, n = isNum(x) ? x : { N: 1, R: 2, P: 3 }[x] || (/^_[1-9]$/.test(String(x)) ? 4 + Number(String(x).slice(1)) : 0);
                    if (n >= 1 && n <= 3) { v.stage = ['N', 'R', 'P'][n - 1]; v.gear = null; } else if (n >= 5 && n <= 13) { v.stage = 'D'; v.gear = n - 4; }
                },
            },
            'de.bmw.infotainment.misc.MDrive': { dataDisplayGearbox: (m) => { v.program = PROGRAMS[m && m.displayProgramGearbox] || null; } },
            'de.bmw.infotainment.vehicle.CDS': {
                statusEngineSpeed2: (m) => { const r = m && m.actualValueRPMEngineCrankshaft; if (isNum(r) && r < 65535) { v.rpm = r * 0.25 < 400 ? 0 : r * 0.25; this.rpmAt = clock(); } },
                statusEngineTemperature: (m) => { if (m) { v.coolant = temp(m.temperatureEngineDrive); v.oil = temp(m.temperatureEngineOilDrive); } },
            },
            'de.bmw.infrastructure.EnvironmentalInformation': {
                ExteriorTemperature: (m) => { const raw = m && m.temperatureExterior; v.outside = isNum(raw) && raw < 255 ? raw * 0.5 - 40 : null; },
            },
            'de.bmw.infotainment.KombiIF': {
                statusRangeTankStatus: (m) => {
                    if (!m) return;
                    if (isNum(m.range) && m.range < 4095) v.range = m.range;
                    if (isNum(m.fluidLevelFuelTank) && m.fluidLevelFuelTank < 255) v.fuel = m.fluidLevelFuelTank;
                },
                statusBordcomputerAverage: (m) => {
                    if (!m) return;
                    v.avgFuel = l100(m.consumptionAverage1BC1, m.statusUnitOfMeasurementConsumptionBC);
                    const s = m.speedAverage1BC1;
                    v.avgSpeed = isNum(s) && s < 4095 ? s * 0.1 * (/MPH/i.test(String(m.statusUnitOfMeasurementSpeedBC || '')) ? 1.609344 : 1) : null;
                },
                statusBordcomputerTravelData: (m) => {
                    if (!m) return;
                    v.tripKm = isNum(m.wayPassed) && m.wayPassed < 65530 ? m.wayPassed : null;   // 65533 seen for no value (Cockpit+ #15)
                    v.tripMin = isNum(m.rideDurationHours) && m.rideDurationHours < 4095 && isNum(m.rideDurationMinutes) && m.rideDurationMinutes < 60 ? m.rideDurationHours * 60 + m.rideDurationMinutes : null;
                },
            },
            'de.bmw.infotainment.drivingexcitement.FES': {
                statusActualValueTorque2: (m) => { const r = m && m.actualValueTorqueCrankshaft; v.torque = isNum(r) && r < 4095 ? r * 0.5 - 1023.5 : null; },
                statusSwitchDriveDynamicSport2: (m) => { const r = m && m.displayBoostPressure; v.boost = isNum(r) && r < 255 ? r * 0.01 : null; },
            },
            'de.bmw.infotainment.vehicle.CDS2': {
                statusLongitudinalAccelerationMassCenter: (m) => { v.gLong = accel(m && m.longitudinalAccelerationCentreOfGravity); },
                statusLateralAccelerationMassCenter: (m) => { v.gLat = accel(m && m.lateralAccelerationCentreOfGravity); },
            },
            'de.bmw.infotainment.vehicle.TPMS': {
                statusTyrePressure: (m) => { if (m) v.tyres = ['FLH', 'FRH', 'RLH', 'RRH'].map((k) => bar(m['actualValuePressureTyre' + k])); },
                statusTyreTemperature: (m) => { if (m) v.tyreTemps = ['FLH', 'FRH', 'RLH', 'RRH'].map((k) => tyreTemp(m['actualValueTemperatureTyre' + k])); },
            },
        };
    }

    rpmFresh(now) { return isNum(this.v.rpm) && now - this.rpmAt < SPEED_STALE_MS; }
    speedFresh(now) { return isNum(this.v.speed) && now - this.speedAt < SPEED_STALE_MS; }
}

const accel = (r) => (isNum(r) && r < 65535 ? (r * 0.002 - 65) / 9.80665 : null);
/** The trip computer's average in l/100 km (tenths of the unit the car is set to), null without one. */
function l100(raw, unit) {
    if (!isNum(raw) || raw <= 0 || raw >= 4095) return null;
    const x = raw * 0.1, u = String(unit === undefined || unit === null ? '' : unit).toUpperCase();
    if (unit === 7 || /UNGUELTIG|INVALID|UNBEFUELLT/.test(u)) return null;
    if (unit === 3 || /MPG_*US/.test(u)) return 235.2146 / x;
    if (unit === 2 || /MPG_*UK/.test(u)) return 282.4809 / x;
    if (unit === 4 || /KM_*S?_*L$/.test(u) && !/100/.test(u)) return 100 / x;
    return x;
}

/** Tyre pressure in bar whatever unit the car sends (tenths of bar, psi or kPa, told apart by the value). */
function bar(raw) {
    if (!isNum(raw) || raw >= 65532) return null;
    const x = raw * 0.1;
    return x >= 0.5 && x < 6 ? x : x >= 7 && x < 60 ? x / 14.5038 : x >= 60 && x <= 600 ? x / 100 : null;
}

/** Tyre temperature in degrees C: the car sends its degrees + 40 (as car_vitals and Cockpit+ read it; a car set to Fahrenheit is not told apart). */
function tyreTemp(raw) { return isNum(raw) && raw >= 0 && raw <= 190 ? raw - 40 : null; }

/** The speed as shown: true, or raised about as BMW's own readout is (Cockpit+'s curve, +2.5 % + 1.5, read 1 km/h over the car's: 1 less). */
function shownSpeed(kmh, match) {
    if (!isNum(kmh)) return null;
    return Math.round(match === 'true' || kmh < 3 ? kmh : kmh * 1.025 + 0.5);
}

module.exports = { CarData, shownSpeed, bar, tyreTemp, l100, SPEED_POLL_MS, SPEED_STALE_MS };
