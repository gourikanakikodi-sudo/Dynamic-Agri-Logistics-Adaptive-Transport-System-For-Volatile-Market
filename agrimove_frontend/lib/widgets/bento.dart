import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

class Entrance extends StatelessWidget {
  final Widget child;
  const Entrance({super.key, required this.child});
  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 370),
      curve: Curves.easeOutCubic,
      child: child,
      builder: (_, t, child) => Opacity(
          opacity: t,
          child: Transform.translate(
              offset: Offset(0, 12 * (1 - t)), child: child)));
}

class AccountLayout extends StatelessWidget {
  const AccountLayout({super.key, required this.form, this.register = false});
  final Widget form;
  final bool register;
  @override
  Widget build(BuildContext context) =>
      Scaffold(body: SafeArea(child: LayoutBuilder(builder: (context, box) {
        final compact = box.maxWidth < 520;
        final margin = compact ? 12.0 : 24.0;
        return SingleChildScrollView(
            padding: EdgeInsets.all(margin),
            child: ConstrainedBox(
                constraints: BoxConstraints(
                    minHeight:
                        (box.maxHeight - 2 * margin).clamp(0, double.infinity)),
                child: Center(
                    child: ConstrainedBox(
                        constraints:
                            BoxConstraints(maxWidth: register ? 560 : 480),
                        child: Entrance(
                            child: Container(
                                padding: EdgeInsets.symmetric(
                                    horizontal: compact ? 16 : 36,
                                    vertical: compact ? 24 : 32),
                                decoration: AppShadows.panel().copyWith(
                                    boxShadow: AppShadows.elevatedShadow),
                                child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      FittedBox(
                                          fit: BoxFit.scaleDown,
                                          child: Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                Container(
                                                    padding:
                                                        const EdgeInsets.all(8),
                                                    decoration: BoxDecoration(
                                                        color: AppColors
                                                            .lightGreen,
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(14)),
                                                    child: const Icon(
                                                        Icons
                                                            .agriculture_rounded,
                                                        color: AppColors
                                                            .primaryGreen,
                                                        size: 36)),
                                                const SizedBox(width: 10),
                                                const DefaultTextStyle(
                                                    style: TextStyle(
                                                        fontFamily: 'Roboto',
                                                        fontSize: 32,
                                                        letterSpacing: -1.3,
                                                        fontWeight:
                                                            FontWeight.w800,
                                                        color: AppColors
                                                            .primaryGreen),
                                                    child: Row(children: [
                                                      Text('Agri'),
                                                      Text('Move',
                                                          style: TextStyle(
                                                              color: AppColors
                                                                  .secondaryGreen))
                                                    ])),
                                                const SizedBox(width: 10),
                                                Container(
                                                    padding: const EdgeInsets
                                                        .symmetric(
                                                        horizontal: 10,
                                                        vertical: 5),
                                                    decoration: BoxDecoration(
                                                        color: AppColors
                                                            .lightGreen,
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(20)),
                                                    child: const Text(
                                                        'Logistics',
                                                        style: TextStyle(
                                                            color: AppColors
                                                                .primaryGreen,
                                                            fontSize: 12,
                                                            fontWeight:
                                                                FontWeight
                                                                    .w700))),
                                              ])),
                                      const SizedBox(height: 10),
                                      const Text(
                                          'Smart Agricultural Transport & Supply Chain',
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                              color: AppColors.textMuted,
                                              fontSize: 14)),
                                      const Divider(height: 40),
                                      if (register)
                                        const Row(children: [
                                          BackButton(),
                                          Expanded(
                                              child: Text(
                                                  'Create AgriMove Account',
                                                  style: TextStyle(
                                                      fontWeight:
                                                          FontWeight.w600,
                                                      color: AppColors
                                                          .primaryGreen)))
                                        ]),
                                      Text(
                                          register
                                              ? 'Join AgriMove Platform'
                                              : 'Welcome back',
                                          style: const TextStyle(
                                              fontSize: 26,
                                              letterSpacing: -.7,
                                              fontWeight: FontWeight.w700)),
                                      const SizedBox(height: 6),
                                      Text(
                                          register
                                              ? 'Choose your role and enter your details.'
                                              : 'Choose a demo role or sign in with your mobile number.',
                                          style: const TextStyle(
                                              color: AppColors.textMuted,
                                              fontSize: 14)),
                                      const SizedBox(height: 24),
                                      form,
                                    ])))))));
      })));
}

class DashboardTitle extends StatelessWidget {
  final String title;
  const DashboardTitle(this.title, {super.key});

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final compact = box.maxWidth < 300;
        return FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: ConstrainedBox(
                constraints: BoxConstraints(
                    maxWidth: box.maxWidth.clamp(140.0, double.infinity)),
                child: Text(title,
                    maxLines: 2,
                    softWrap: true,
                    style: TextStyle(
                        color: AppColors.primaryGreen,
                        fontSize: compact ? 17 : 21,
                        height: 1.15))));
      });
}

class WorkspaceHeader extends StatelessWidget {
  final String role, name, detail;
  final Widget? action;
  final int? completed, total;
  const WorkspaceHeader(
      {super.key,
      required this.role,
      required this.name,
      this.detail = '',
      this.action,
      this.completed,
      this.total});
  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final wide = box.maxWidth >= 680;
        final ring = completed != null && (total ?? 0) > 0;
        final text = Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(role,
                  style: const TextStyle(
                      fontSize: 11,
                      letterSpacing: 1.5,
                      fontWeight: FontWeight.w800,
                      color: AppColors.forest)),
              const SizedBox(height: 7),
              Text(name,
                  style: TextStyle(
                      fontSize: wide ? 36 : 26,
                      height: 1.12,
                      letterSpacing: -1.15,
                      fontWeight: FontWeight.w800)),
              if (detail.isNotEmpty) ...[
                const SizedBox(height: 7),
                Text(detail,
                    style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                        color: AppColors.textBody))
              ],
              if (action != null && !wide) ...[
                const SizedBox(height: 12),
                action!
              ],
            ]);
        final banner = Container(
            decoration: AppShadows.panel(color: AppColors.lightGreen),
            child: Padding(
                padding: EdgeInsets.all(wide ? 28 : 20),
                child: Row(children: [
                  Expanded(child: text),
                  if (wide && action != null) ...[
                    const SizedBox(width: 12),
                    action!
                  ]
                ])));
        if (!ring || !wide) return banner;
        final ratio = (completed! / total!).clamp(0.0, 1.0);
        return IntrinsicHeight(
            child:
                Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(child: banner),
          const SizedBox(width: 14),
          Container(
              width: box.maxWidth > 920 ? 232 : 166,
              padding: const EdgeInsets.all(16),
              decoration: AppShadows.panel(),
              child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    SizedBox.square(
                        dimension: 66,
                        child: Stack(alignment: Alignment.center, children: [
                          Positioned.fill(
                              child: TweenAnimationBuilder<double>(
                                  tween: Tween(begin: 0, end: ratio),
                                  duration: const Duration(milliseconds: 520),
                                  builder: (_, v, child) =>
                                      CircularProgressIndicator(
                                          value: v,
                                          strokeCap: StrokeCap.round,
                                          strokeWidth: 7,
                                          color: AppColors.primaryGreen,
                                          backgroundColor:
                                              AppColors.lightGreen))),
                          Text('${(ratio * 100).round()}%',
                              style: const TextStyle(
                                  color: AppColors.primaryGreen,
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold))
                        ])),
                    const SizedBox(height: 12),
                    Text('$completed of $total delivered',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                            color: AppColors.primaryGreen, fontSize: 12))
                  ]))
        ]));
      });
}

/// A proportional bar with an explicit legend. Zero totals have no filled segment.
class LoadChart extends StatelessWidget {
  final Map<String, num> data;
  final String title;
  const LoadChart({super.key, required this.title, required this.data});
  @override
  Widget build(BuildContext context) {
    const colors = AppColors.chartColors;
    final sum = data.values.fold<num>(0, (a, b) => a + b);
    if (sum <= 0) return const SizedBox.shrink();
    return Container(
        margin: const EdgeInsets.only(top: 16),
        padding: const EdgeInsets.all(20),
        decoration: AppShadows.panel(),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title,
              style: const TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -.5)),
          const SizedBox(height: 14),
          ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: Row(children: [
                for (final (index, value) in data.values.indexed)
                  if (value > 0)
                    Expanded(
                        flex: (10000 * value / sum).ceil(),
                        child: ColoredBox(
                            color: colors[index % 4],
                            child: const SizedBox(height: 13)))
              ])),
          const SizedBox(height: 12),
          Wrap(spacing: 20, runSpacing: 8, children: [
            for (final (index, item) in data.entries.indexed)
              Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.circle, size: 10, color: colors[index % 4]),
                const SizedBox(width: 6),
                Flexible(
                    child: Text(
                        '${item.key}  ${item.value % 1 == 0 ? item.value.toInt() : item.value}',
                        style: const TextStyle(
                            fontSize: 13, fontWeight: FontWeight.w600)))
              ])
          ])
        ]));
  }
}
