import 'app_stat_card.dart';
import 'bento.dart';
import 'package:flutter/material.dart';

/// Responsive Breakpoint Tokens for AgriMove
class AppBreakpoints {
  static const double mobile = 640.0;
  static const double tablet = 1024.0;
  static const double desktop = 1280.0;

  static bool isMobile(BuildContext context) =>
      MediaQuery.of(context).size.width < mobile;

  static bool isTablet(BuildContext context) {
    final width = MediaQuery.of(context).size.width;
    return width >= mobile && width < tablet;
  }

  static bool isDesktop(BuildContext context) =>
      MediaQuery.of(context).size.width >= tablet;
}

/// Max Content Width wrapper to prevent wide stretch on Desktop & Web
class MaxContentWidth extends StatelessWidget {
  final Widget child;
  final double maxWidth;
  final EdgeInsetsGeometry padding;

  const MaxContentWidth({
    super.key,
    required this.child,
    this.maxWidth = 1200.0,
    this.padding = const EdgeInsets.symmetric(horizontal: 16.0),
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: Padding(
          padding: MediaQuery.sizeOf(context).width < 600 &&
                  padding == const EdgeInsets.symmetric(horizontal: 16)
              ? EdgeInsets.zero
              : padding,
          child: child,
        ),
      ),
    );
  }
}

/// Responsive Layout Builder to supply role screens with adaptive layouts
class ResponsiveLayout extends StatelessWidget {
  final Widget mobile;
  final Widget? tablet;
  final Widget? desktop;

  const ResponsiveLayout({
    super.key,
    required this.mobile,
    this.tablet,
    this.desktop,
  });

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth >= AppBreakpoints.tablet && desktop != null) {
          return desktop!;
        }
        if (constraints.maxWidth >= AppBreakpoints.mobile && tablet != null) {
          return tablet!;
        }
        return mobile;
      },
    );
  }
}

/// Responsive Grid that automatically determines column count based on viewport width
class ResponsiveGrid extends StatelessWidget {
  final List<Widget> children;
  final double spacing;
  final double runSpacing;
  final int? mobileColumns;
  final int? tabletColumns;
  final int? desktopColumns;

  const ResponsiveGrid({
    super.key,
    required this.children,
    this.spacing = 16.0,
    this.runSpacing = 16.0,
    this.mobileColumns = 1,
    this.tabletColumns = 2,
    this.desktopColumns = 3,
  });

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth;
        if (children.isNotEmpty && children.every((e) => e is AppStatCard)) {
          final n = children.length;
          final narrow =
              width < 310 || MediaQuery.textScalerOf(context).scale(14) > 20;
          final count = narrow
              ? 1
              : width < 650
                  ? 2
                  : (n <= 5 && width >= n * 195 ? n : 3);
          final rows = <Widget>[];
          int i = 0;
          while (i < n) {
            final remaining = n - i;
            final size = i == 0 && n.isOdd && count == 2
                ? 1
                : remaining < count
                    ? remaining
                    : count;
            rows.add(IntrinsicHeight(
                child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                  for (int col = 0; col < size; col++) ...[
                    if (col > 0) SizedBox(width: spacing),
                    Expanded(child: children[i + col])
                  ]
                ])));
            i += size;
          }
          return Entrance(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
            for (final (index, row) in rows.indexed) ...[
              if (index > 0) SizedBox(height: runSpacing),
              row
            ]
          ]));
        }
        int columns = mobileColumns ?? 1;
        if (width >= AppBreakpoints.tablet) {
          columns = desktopColumns ?? 3;
        } else if (width >= AppBreakpoints.mobile) {
          columns = tabletColumns ?? 2;
        }

        if (columns <= 1) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: children
                .map((c) => Padding(
                      padding: EdgeInsets.only(bottom: runSpacing),
                      child: c,
                    ))
                .toList(),
          );
        }

        final itemWidth = (width - ((columns - 1) * spacing)) / columns;
        return Wrap(
          spacing: spacing,
          runSpacing: runSpacing,
          children: children
              .map((c) => SizedBox(width: itemWidth, child: c))
              .toList(),
        );
      },
    );
  }
}
