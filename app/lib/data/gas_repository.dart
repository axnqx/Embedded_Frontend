import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_database/firebase_database.dart';

import '../models/gas_reading.dart';

class GasRepository {
  GasRepository({
    required FirebaseApp app,
    required String databaseUrl,
    this.path = 'sensor_logs',
  }) : _ref = FirebaseDatabase.instanceFor(
         app: app,
         databaseURL: databaseUrl,
       ).ref(path);

  final DatabaseReference _ref;
  final String path;

  Stream<List<GasReading>> watchReadings({int limit = 60}) =>
      _ref.limitToLast(limit).onValue.map((event) {
        final value = event.snapshot.value;
        if (value is! Map) return const <GasReading>[];
        final readings =
            value.values.whereType<Map>().map(GasReading.fromMap).toList()
              ..sort((a, b) => a.timestamp.compareTo(b.timestamp));
        return readings;
      });
}
