import 'package:flutter/material.dart';

import '../models/gas_reading.dart';

class GasLineChart extends StatelessWidget {
  const GasLineChart({required this.readings, super.key});
  final List<GasReading> readings;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: double.infinity,
    height: 220,
    child: CustomPaint(
      painter: _ChartPainter(
        readings: readings,
        lineColor: Theme.of(context).colorScheme.primary,
        gridColor: Theme.of(context).dividerColor,
      ),
    ),
  );
}

class _ChartPainter extends CustomPainter {
  _ChartPainter({
    required this.readings,
    required this.lineColor,
    required this.gridColor,
  });
  final List<GasReading> readings;
  final Color lineColor;
  final Color gridColor;

  @override
  void paint(Canvas canvas, Size size) {
    // CustomPaint is given the full card width by GasLineChart. Keep a small,
    // symmetric gutter so the plot is centered instead of collapsing to its
    // intrinsic left-side size.
    final leftGutter = size.width < 180 ? 28.0 : 42.0;
    final rightGutter = size.width < 180 ? 10.0 : 18.0;
    final chart = Rect.fromLTWH(
      leftGutter,
      12,
      (size.width - leftGutter - rightGutter)
          .clamp(1.0, double.infinity)
          .toDouble(),
      size.height - 34,
    );
    final gridPaint = Paint()
      ..color = gridColor.withValues(alpha: .45)
      ..strokeWidth = 1;
    for (var i = 0; i < 4; i++) {
      final y = chart.top + chart.height * i / 3;
      canvas.drawLine(Offset(chart.left, y), Offset(chart.right, y), gridPaint);
    }
    if (readings.isEmpty) return;

    final values = readings.map((reading) => reading.adcValue).toList();
    final minValue = values.reduce((a, b) => a < b ? a : b);
    final maxValue = values.reduce((a, b) => a > b ? a : b);
    final range = (maxValue - minValue).abs() < 1 ? 1 : maxValue - minValue;
    final path = Path();
    for (var i = 0; i < values.length; i++) {
      final x =
          chart.left +
          (values.length == 1 ? .5 : i / (values.length - 1)) * chart.width;
      final y = chart.bottom - ((values[i] - minValue) / range) * chart.height;
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    canvas.drawPath(
      path,
      Paint()
        ..color = lineColor
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3,
    );
    final labels = TextPainter(textDirection: TextDirection.ltr);
    for (final item in [(minValue, chart.bottom), (maxValue, chart.top)]) {
      labels.text = TextSpan(
        text: item.$1.toStringAsFixed(0),
        style: TextStyle(color: gridColor, fontSize: 11),
      );
      labels.layout();
      labels.paint(canvas, Offset(0, item.$2 - labels.height / 2));
    }
  }

  @override
  bool shouldRepaint(covariant _ChartPainter oldDelegate) =>
      oldDelegate.readings != readings;
}
