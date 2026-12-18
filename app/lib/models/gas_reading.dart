class GasReading {
  const GasReading({
    required this.timestamp,
    required this.adcValue,
    required this.voltage,
    required this.sensorResistance,
    required this.alarmStatus,
  });

  final DateTime timestamp;
  final double adcValue;
  final double voltage;
  final double sensorResistance;
  final String alarmStatus;

  factory GasReading.fromMap(Map<dynamic, dynamic> map) {
    final rawTimestamp = map['timestamp']?.toString();
    return GasReading(
      timestamp: DateTime.tryParse(rawTimestamp ?? '') ?? DateTime.now(),
      adcValue: _number(map['adc_value'] ?? map['ADC_val']),
      voltage: _number(map['voltage'] ?? map['v_out'] ?? map['V_out']),
      sensorResistance: _number(
        map['sensor_resistance'] ?? map['estimated_rs'] ?? map['Estimated R_s'],
      ),
      alarmStatus: _status(
        map['alarm_status'],
        map['alarm_active'] ?? map['alarm'],
      ),
    );
  }

  static double _number(Object? value) =>
      value is num ? value.toDouble() : double.tryParse('$value') ?? 0;

  static String _status(Object? status, Object? legacyAlarm) {
    final normalized = status?.toString().toLowerCase();
    if ({'normal', 'warning', 'critical', 'recovered'}.contains(normalized)) {
      return normalized!;
    }
    return legacyAlarm == true || legacyAlarm.toString().toLowerCase() == 'true'
        ? 'warning'
        : 'normal';
  }
}
