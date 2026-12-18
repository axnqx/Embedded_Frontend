import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';

import 'data/gas_repository.dart';
import 'models/gas_reading.dart';
import 'widgets/gas_line_chart.dart';

const databaseUrl = String.fromEnvironment(
  'FIREBASE_DATABASE_URL',
  defaultValue:
      'https://fcm-rpi-e9364-default-rtdb.asia-southeast1.firebasedatabase.app',
);

class MyHome extends StatefulWidget {
  const MyHome({super.key});
  @override
  State<MyHome> createState() => _MyHomeState();
}

class _MyHomeState extends State<MyHome> {
  late final GasRepository _repository;

  @override
  void initState() {
    super.initState();
    _repository = GasRepository(app: Firebase.app(), databaseUrl: databaseUrl);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: Padding(
        padding: const EdgeInsets.all(8),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: Image.asset('assets/gasguard_logo.png'),
        ),
      ),
      title: const Text('GasGuard'),
      actions: [
        StreamBuilder<List<GasReading>>(
          stream: _repository.watchReadings(limit: 1),
          builder: (context, snapshot) => Padding(
            padding: const EdgeInsets.only(right: 16),
            child: Icon(
              Icons.circle,
              size: 12,
              color: snapshot.hasData ? Colors.greenAccent : Colors.grey,
            ),
          ),
        ),
      ],
    ),
    body: StreamBuilder<List<GasReading>>(
      stream: _repository.watchReadings(),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return _Message('Could not read Firebase: ${snapshot.error}');
        }
        if (!snapshot.hasData) {
          return const Center(child: CircularProgressIndicator());
        }
        final readings = snapshot.data!;
        if (readings.isEmpty) return const _Message('Waiting for sensor data…');
        final latest = readings.last;
        return RefreshIndicator(
          onRefresh: () async => setState(() {}),
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
            children: [
              _AlarmCard(reading: latest),
              const SizedBox(height: 16),
              _MetricGrid(reading: latest),
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Live ADC history',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Last ${readings.length} readings',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                      const SizedBox(height: 12),
                      GasLineChart(readings: readings),
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      },
    ),
  );
}

class _AlarmCard extends StatelessWidget {
  const _AlarmCard({required this.reading});
  final GasReading reading;
  @override
  Widget build(BuildContext context) {
    final alarm = reading.alarmStatus;
    final critical = alarm == 'critical';
    return Card(
      color: critical
          ? Colors.red.shade900
          : alarm == 'warning'
          ? Colors.orange.shade900
          : Colors.teal.shade900,
      child: ListTile(
        contentPadding: const EdgeInsets.all(16),
        leading: Icon(
          alarm == 'normal'
              ? Icons.shield_outlined
              : Icons.warning_amber_rounded,
          size: 42,
        ),
        title: Text(
          alarm.toUpperCase(),
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
        subtitle: Text(
          alarm == 'critical'
              ? 'Critical gas level'
              : alarm == 'warning'
              ? 'Elevated gas level'
              : alarm == 'recovered'
              ? 'Gas level recovered'
              : 'Monitoring sensor readings',
        ),
      ),
    );
  }
}

class _MetricGrid extends StatelessWidget {
  const _MetricGrid({required this.reading});
  final GasReading reading;
  @override
  Widget build(BuildContext context) => GridView.count(
    crossAxisCount: 2,
    crossAxisSpacing: 12,
    mainAxisSpacing: 12,
    childAspectRatio: 1.8,
    shrinkWrap: true,
    physics: const NeverScrollableScrollPhysics(),
    children: [
      _Metric(
        label: 'ADC value',
        value: reading.adcValue.toStringAsFixed(0),
        icon: Icons.sensors,
      ),
      _Metric(
        label: 'Voltage',
        value: '${reading.voltage.toStringAsFixed(2)} V',
        icon: Icons.bolt,
      ),
      _Metric(
        label: 'Resistance',
        value: '${reading.sensorResistance.toStringAsFixed(0)} Ω',
        icon: Icons.tune,
      ),
      _Metric(
        label: 'Updated',
        value: _time(reading.timestamp),
        icon: Icons.schedule,
      ),
    ],
  );
}

class _Metric extends StatelessWidget {
  const _Metric({required this.label, required this.value, required this.icon});
  final String label;
  final String value;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: Row(
        children: [
          Icon(icon, size: 20),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(label, style: Theme.of(context).textTheme.bodySmall),
                Text(
                  value,
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

String _time(DateTime value) =>
    '${value.hour.toString().padLeft(2, '0')}:${value.minute.toString().padLeft(2, '0')}:${value.second.toString().padLeft(2, '0')}';

class _Message extends StatelessWidget {
  const _Message(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Text(text, textAlign: TextAlign.center),
    ),
  );
}
