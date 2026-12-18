import 'package:app/homepage.dart';
import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'firebase_options.dart';

Future<void> _backgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
}

const _alarmChannel = AndroidNotificationChannel(
  'gas_alerts_urgent_v2',
  'Gas alarms',
  description: 'Urgent gas leak alarms',
  importance: Importance.max,
  playSound: true,
);

final _localNotifications = FlutterLocalNotificationsPlugin();

Future<void> _configureNotifications() async {
  const initialization = InitializationSettings(
    android: AndroidInitializationSettings('@mipmap/ic_launcher'),
    iOS: DarwinInitializationSettings(),
  );
  await _localNotifications.initialize(initialization);
  await _localNotifications
      .resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin
      >()
      ?.createNotificationChannel(_alarmChannel);
}

Future<void> _showForegroundAlert(RemoteMessage message) async {
  final notification = message.notification;
  if (notification == null) return;
  await _localNotifications.show(
    notification.hashCode,
    notification.title ?? 'Gas leak alert',
    notification.body ?? 'Critical gas level detected',
    const NotificationDetails(
      android: AndroidNotificationDetails(
        'gas_alerts_urgent_v2',
        'Gas alarms',
        channelDescription: 'Urgent gas leak alarms',
        importance: Importance.max,
        priority: Priority.max,
        playSound: true,
        fullScreenIntent: true,
      ),
    ),
  );
}

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
  await _configureNotifications();

  final messaging = FirebaseMessaging.instance;
  await messaging.requestPermission(alert: true, badge: true, sound: true);
  await messaging.subscribeToTopic('sensor_alerts');
  FirebaseMessaging.onBackgroundMessage(_backgroundHandler);
  FirebaseMessaging.onMessage.listen(_showForegroundAlert);

  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  // This widget is the root of your application.
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'GasGuard',
      themeMode: ThemeMode.system,
      theme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: Colors.teal,
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF0B1114),
        cardTheme: const CardThemeData(margin: EdgeInsets.zero),
      ),
      home: const MyHome(),
      debugShowCheckedModeBanner: false,
    );
  }
}
