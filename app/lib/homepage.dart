import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/material.dart';

class MyHome extends StatefulWidget {
  const MyHome({super.key});

  @override
  State<MyHome> createState() => _MyHomeState();
}

class _MyHomeState extends State<MyHome> {
  int _adcValue = 0;
  double _vOut = 0.0;
  double _estimatedRs = 0.0;
  bool _alarmActive = false;

  // Track the subscription so we can cancel it when the widget closes
  StreamSubscription<DatabaseEvent>? _dbSubscription;

  @override
  void initState() {
    super.initState();
    _listenToDatabase();
  }

  void _listenToDatabase() {
    // Explicitly specify your Singapore database URL!
    final databaseRef = FirebaseDatabase.instanceFor(
      app: Firebase.app(),
      databaseURL:
          'https://fcm-rpi-e9364-default-rtdb.asia-southeast1.firebasedatabase.app',
    ).ref('sensor_logs');

    _dbSubscription = databaseRef.limitToLast(1).onValue.listen((event) {
      final Map<dynamic, dynamic>? data =
          event.snapshot.value as Map<dynamic, dynamic>?;

      if (data != null && data.isNotEmpty) {
        final String pushKey = data.keys.first.toString();
        final Map<String, dynamic> latestReading = Map<String, dynamic>.from(
          data[pushKey],
        );

        // Call setState here to update your UI!
        setState(() {
          _adcValue = latestReading['adc_value'] ?? 0;
          _vOut = (latestReading['v_out'] as num?)?.toDouble() ?? 0.0;
          _estimatedRs =
              (latestReading['estimated_rs'] as num?)?.toDouble() ?? 0.0;
          _alarmActive = latestReading['alarm_active'] ?? false;
        });
      }
    });
  }

  @override
  void dispose() {
    _dbSubscription?.cancel(); // Cancel subscription to prevent memory leaks
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MQ-2 Gas Monitor',
      theme: ThemeData(brightness: Brightness.dark),
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        appBar: AppBar(title: const Text('R-Pi MQ-2 Monitor')),
        body: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                _alarmActive ? '⚠️ GAS LEAK DETECTED ⚠️' : '✅ Safe',
                style: TextStyle(
                  fontSize: 22,
                  color: _alarmActive ? Colors.red : Colors.green,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 30),
              Text(
                'ADC Value: $_adcValue',
                style: const TextStyle(
                  fontSize: 32,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                'Voltage: ${_vOut.toStringAsFixed(2)} V',
                style: const TextStyle(fontSize: 18),
              ),
              Text(
                'Rs: ${_estimatedRs.toStringAsFixed(0)} Ω',
                style: const TextStyle(fontSize: 18),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
