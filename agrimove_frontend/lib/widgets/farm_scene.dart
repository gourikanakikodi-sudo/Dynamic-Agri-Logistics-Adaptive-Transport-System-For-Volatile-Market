import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

/// Scalable, locally painted landscape shared by account and operations views.
class FarmScene extends StatelessWidget {
  final bool compact;
  const FarmScene({super.key, this.compact = false});
  @override
  Widget build(BuildContext context) => ExcludeSemantics(
      child: RepaintBoundary(
          child: ClipRect(
              child: CustomPaint(
                  painter: _Landscape(compact), size: Size.infinite))));
}

class _Landscape extends CustomPainter {
  final bool compact;
  const _Landscape(this.compact);
  @override
  void paint(Canvas c, Size size) {
    const ink = AppColors.charcoal,
        pine = AppColors.forest,
        sun = AppColors.yellow;
    const meadow = Color(0xff8ec6a3),
        grass = Color(0xff579975),
        cream = AppColors.cream;
    const lilac = AppColors.lavender;
    final scale = math.min(size.width / 540, size.height / 330);
    c.translate((size.width - 540 * scale) / 2, size.height - 330 * scale);
    c.scale(scale);
    final p = Paint()..strokeCap = StrokeCap.round;
    void fill(Path path, Color color) => c.drawPath(
        path,
        p
          ..color = color
          ..style = PaintingStyle.fill);
    void line(Path path, Color color, double width) => c.drawPath(
        path,
        p
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = width);
    void dot(double x, double y, double r, Color color) => c.drawCircle(
        Offset(x, y),
        r,
        p
          ..color = color
          ..style = PaintingStyle.fill);
    void box(double x, double y, double w, double h, Color color,
            [double radius = 0]) =>
        c.drawRRect(
            RRect.fromRectAndRadius(
                Rect.fromLTWH(x, y, w, h), Radius.circular(radius)),
            p
              ..color = color
              ..style = PaintingStyle.fill);
    void leaf(double x, double y, double angle, double length, Color color) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      fill(
          Path()
            ..moveTo(0, 0)
            ..quadraticBezierTo(-length * .55, -length * .6, 0, -length)
            ..quadraticBezierTo(length * .55, -length * .4, 0, 0),
          color);
      c.restore();
    }

    dot(390, 90, 64, sun);
    for (final (x, y) in [(83.0, 56.0), (290.0, 89.0), (445.0, 49.0)]) {
      box(x, y, 60, 9, cream, 8);
      dot(x + 20, y, 10, cream);
      dot(x + 34, y - 4, 13, cream);
    }
    for (final (x, y) in [(206.0, 48.0), (232.0, 37.0), (247.0, 58.0)]) {
      line(
          Path()
            ..moveTo(x, y)
            ..quadraticBezierTo(x + 6, y, x + 9, y + 5)
            ..quadraticBezierTo(x + 12, y, x + 18, y),
          pine,
          2);
    }
    fill(
        Path()
          ..moveTo(-700, 145)
          ..lineTo(0, 145)
          ..quadraticBezierTo(90, 54, 223, 143)
          ..quadraticBezierTo(344, 64, 490, 138)
          ..lineTo(1150, 140)
          ..lineTo(1150, 340)
          ..lineTo(-700, 340),
        lilac);
    fill(
        Path()
          ..moveTo(-700, 180)
          ..lineTo(0, 174)
          ..quadraticBezierTo(140, 89, 320, 164)
          ..quadraticBezierTo(468, 70, 570, 116)
          ..lineTo(1150, 110)
          ..lineTo(1150, 340)
          ..lineTo(-700, 340),
        meadow);
    void tree(double x, double y, double h) {
      box(x - 2, y - h, 4, h, pine, 2);
      leaf(x, y - 8, 0, h, pine);
      line(
          Path()
            ..moveTo(x, y - 4)
            ..lineTo(x, y - h * .74),
          meadow,
          1.6);
    }

    tree(63, 173, 66);
    tree(94, 173, 90);
    tree(449, 149, 45);
    tree(481, 151, 68);
    box(146, 125, 79, 42, cream);
    fill(
        Path()
          ..moveTo(137, 127)
          ..lineTo(160, 105)
          ..lineTo(210, 105)
          ..lineTo(235, 127),
        pine);
    box(168, 137, 15, 28, pine, 2);
    box(194, 136, 15, 14, grass, 2);
    box(228, 111, 23, 55, cream);
    dot(239.5, 111, 11.5, cream);
    box(227, 110, 25, 4, pine);
    fill(
        Path()
          ..moveTo(-700, 160)
          ..lineTo(0, 160)
          ..cubicTo(180, 147, 308, 200, 545, 220)
          ..lineTo(1150, 220)
          ..lineTo(1150, 335)
          ..lineTo(-700, 335),
        sun);
    for (var i = 0; i < 7; i++) {
      line(
          Path()
            ..moveTo(-12, 166 + i * 7)
            ..quadraticBezierTo(100, 154 + i * 7, 360, 204 + i * 9),
          const Color(0xffe1b766),
          2);
    }
    fill(
        Path()
          ..moveTo(-700, 245)
          ..lineTo(0, 245)
          ..quadraticBezierTo(400, 102, 570, 150)
          ..lineTo(1150, 150)
          ..lineTo(1150, 340)
          ..lineTo(-700, 340),
        grass);
    for (var i = 0; i < 10; i++) {
      line(
          Path()
            ..moveTo(120 + i * 55, 248)
            ..quadraticBezierTo(235 + i * 34, 175, 475 + i * 7, 147),
          meadow,
          4);
    }
    box(-700, 244, 1900, 44, cream);
    box(-700, 287, 1900, 60, pine);
    for (int i = 0; i < 9; i++) {
      box(15 + i * 65, 266, 31, 3, const Color(0xffc0bc9c), 2);
    }
    // Produce lorry, crates, cab and wheel hubs.
    c.save();
    c.translate(265, 249);
    c.scale(compact ? 1.22 : 1.09);
    box(-113, 10, 240, 6, ink.withValues(alpha: .15), 5);
    box(-98, -22, 193, 22, ink, 5);
    for (var i = 0; i < 3; i++) {
      final x = -96 + i * 39.0;
      for (var j = 0; j < 4; j++) {
        leaf(x + 19, -53, (j - 1.5) * .59, 23 + (j % 2) * 9,
            j.isEven ? pine : grass);
      }
      box(x, -58, 37, 31, sun, 3);
      for (var j = 0; j < 3; j++) {
        box(x + 3, -53 + j * 8, 31, 3, const Color(0xffbe8e49), 2);
      }
    }
    box(-101, -43, 126, 35, pine, 4);
    box(-102, -46, 128, 5, ink, 2);
    for (var i = 0; i < 5; i++) {
      box(-93 + i * 24, -39, 3, 26, grass, 1);
    }
    fill(
        Path()
          ..moveTo(26, -7)
          ..lineTo(26, -76)
          ..quadraticBezierTo(26, -83, 35, -83)
          ..lineTo(65, -83)
          ..quadraticBezierTo(72, -83, 76, -75)
          ..lineTo(93, -43)
          ..lineTo(104, -38)
          ..lineTo(104, -7)
          ..close(),
        lilac);
    fill(
        Path()
          ..moveTo(41, -73)
          ..lineTo(66, -73)
          ..lineTo(81, -44)
          ..lineTo(41, -44)
          ..close(),
        ink);
    box(38, -34, 12, 4, pine, 2);
    box(93, -26, 12, 9, sun, 2);
    box(88, -10, 21, 7, ink, 2);
    for (final x in [-67.0, 65.0]) {
      dot(x, -3, 20, ink);
      dot(x, -3, 10, cream);
      dot(x, -3, 5, grass);
    }
    c.restore();
    for (var i = 0; i < 16; i++) {
      final x = 10 + i * 36.0;
      leaf(x, 334, -.72, 32 + i % 3 * 12, grass);
      leaf(x, 334, .55, 28 + i % 4 * 8, meadow);
    }
    for (final x in [22.0, 509.0]) {
      for (var j = -2; j <= 2; j++) {
        leaf(x, 303, j * .42, 72.0 - 12 * j.abs(), pine);
      }
      for (var j = -1; j <= 1; j++) {
        leaf(x, 311, j * .61, 48.0 - 6 * j.abs(), grass);
      }
    }
  }

  @override
  bool shouldRepaint(_Landscape old) => old.compact != compact;
}
