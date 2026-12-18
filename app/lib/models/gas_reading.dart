class GasReading {
  const GasReading({
    required this.timestamp,
    required this.adcValue,
    required this.voltage,
    required this.sensorResistance,
    required this.alarmActive,
  });

  final DateTime timestamp;
  final double adcValue;
  final double voltage;
  final double sensorResistance;
  final bool alarmActive;

  factory GasReading.fromMap(Map<dynamic, dynamic> map) {
    final rawTimestamp = map['timestamp']?.toString();
    return GasReading(
      timestamp: DateTime.tryParse(rawTimestamp ?? '') ?? DateTime.now(),
      adcValue: _number(map['adc_value'] ?? map['ADC_val']),
      voltage: _number(map['voltage'] ?? map['v_out'] ?? map['V_out']),
      sensorResistance: _number(
        map['sensor_resistance'] ?? map['estimated_rs'] ?? map['Estimated R_s'],
      ),
      alarmActive: _bool(map['alarm_active'] ?? map['alarm']),
    );
  }

  static double _number(Object? value) =>
      value is num ? value.toDouble() : double.tryParse('$value') ?? 0;

  static bool _bool(Object? value) =>
      value == true || value.toString().toLowerCase() == 'true';
}
