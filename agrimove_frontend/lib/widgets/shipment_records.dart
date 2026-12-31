import 'package:flutter/material.dart';
import '../services/api_service.dart';

class ShipmentRecords extends StatelessWidget {
  final String token;
  final String role;
  final VoidCallback refresh;
  const ShipmentRecords(this.token, this.role, this.refresh, {super.key});

  @override
  Widget build(BuildContext context) {
    final pages = <String, String>{
      if (role != 'FARMER') 'Transport requests': '/transport-requests',
      'Quotations': '/quotations',
      'Invoices': '/invoices',
      if (role == 'FARMER') 'Shipment updates': '/tracking',
      if (role == 'AGENT') ...{
        'Manage vehicles': '/vehicles',
        'Manage drivers': '/providers/me/drivers'
      },
      if (role == 'ADMIN') ...{
        'Driver verification': '/drivers',
        'Account access': '/users',
        'Vehicles': '/vehicles',
        'Disruptions and reassignments': '/tracking?eventType=EXCEPTION',
        'Audit log': '/admin/audit-logs',
      }
    };
    return PopupMenuButton<String>(
        tooltip: 'Shipment records',
        icon: const Icon(Icons.folder_open_outlined),
        itemBuilder: (_) => [
              for (final title in pages.keys)
                PopupMenuItem(value: title, child: Text(title))
            ],
        onSelected: (title) async {
          await Navigator.push(
              context,
              MaterialPageRoute(
                  builder: (_) => _Records(title, pages[title]!, role, token)));
          if (context.mounted) refresh();
        });
  }
}

class _Records extends StatefulWidget {
  final String title, path, role, token;
  const _Records(this.title, this.path, this.role, this.token);
  @override
  State<_Records> createState() => _RecordsState();
}

class _RecordsState extends State<_Records> {
  late Future<List<Map<String, dynamic>>> rows = load();
  bool saving = false;
  Future<List<Map<String, dynamic>>> load() =>
      ApiService.records(widget.token, widget.path);
  void reload() => setState(() {
        rows = load();
      });

  Future<void> change(String path, Map<String, dynamic> fields,
      {bool patch = true, String successMessage = 'Saved'}) async {
    if (saving) return;
    setState(() => saving = true);
    try {
      await ApiService.submit(widget.token, path, fields, patch: patch);
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(successMessage)));
        reload();
      }
    } catch (e) {
      if (mounted)
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> quote(Map<String, dynamic> row) async {
    final price = TextEditingController(text: row['proposedPrice']?.toString());
    final edit = widget.path == '/quotations';
    final request = edit && row['transportRequestId'] is Map
        ? row['transportRequestId']
        : row;
    String local(dynamic value) =>
        DateTime.tryParse(value?.toString() ?? '')?.toLocal().toString() ?? '';
    final pickup = TextEditingController(
        text: local(
            row['estimatedPickupDate'] ?? request['requestedPickupTime']));
    final delivery = TextEditingController(
        text:
            local(row['estimatedDeliveryDate'] ?? request['deliveryDeadline']));
    final amount = await showDialog<double>(
        context: context,
        builder: (ctx) => AlertDialog(
                title: const Text('Freight quotation'),
                content: SingleChildScrollView(
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                  TextField(
                      controller: price,
                      keyboardType: TextInputType.number,
                      decoration:
                          const InputDecoration(labelText: 'Price in INR')),
                  TextField(
                      controller: pickup,
                      decoration: const InputDecoration(
                          labelText: 'Pickup (local date and time)')),
                  TextField(
                      controller: delivery,
                      decoration: const InputDecoration(
                          labelText: 'Delivery (local date and time)'))
                ])),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(ctx),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () {
                        final value = double.tryParse(price.text);
                        if (value != null && value.isFinite && value > 0)
                          Navigator.pop(ctx, value);
                      },
                      child: const Text('Save quote'))
                ]));
    if (amount != null && mounted)
      await change(
          edit ? "/quotations/${row['id']}" : '/quotations',
          {
            'proposedPrice': amount,
            if (pickup.text.isNotEmpty)
              'estimatedPickupDate':
                  DateTime.tryParse(pickup.text)?.toUtc().toIso8601String() ??
                      pickup.text,
            if (delivery.text.isNotEmpty)
              'estimatedDeliveryDate':
                  DateTime.tryParse(delivery.text)?.toUtc().toIso8601String() ??
                      delivery.text,
            if (!edit) 'transportRequestId': row['id']
          },
          patch: edit);
  }

  Future<void> addFleetMember() async {
    final vehicle = widget.path == '/vehicles';
    if (!vehicle) {
      await inviteDriver();
      return;
    }
    final labels = vehicle
        ? [
            'Registration number',
            'Vehicle type (e.g. TRUCK)',
            'Make',
            'Model',
            'Year',
            'Capacity in tonnes'
          ]
        : [];
    final fields = [for (final _ in labels) TextEditingController()];
    final form = GlobalKey<FormState>();
    final saved = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
                title: Text(vehicle ? 'Add vehicle' : 'Add driver'),
                content: SingleChildScrollView(
                    child: Form(
                        key: form,
                        child:
                            Column(mainAxisSize: MainAxisSize.min, children: [
                          for (final (i, label) in labels.indexed)
                            TextFormField(
                                controller: fields[i],
                                decoration: InputDecoration(labelText: label),
                                validator: (val) =>
                                    val == null || val.trim().isEmpty
                                        ? 'Required'
                                        : null)
                        ]))),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.pop(ctx),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () {
                        if (form.currentState!.validate())
                          Navigator.pop(ctx, true);
                      },
                      child: const Text('Save'))
                ]));
    if (saved != true || !mounted) return;
    final values = fields.map((c) => c.text.trim()).toList();
    await change(
        vehicle ? '/vehicles' : '/drivers',
        vehicle
            ? {
                'registrationNumber': values[0],
                'vehicleType': values[1].toUpperCase(),
                'make': values[2],
                'model': values[3],
                'year': values[4],
                'capacity': {'weightTons': values[5]}
              }
            : {
                'userId': values[0],
                'licenseNumber': values[1],
                'licenseType': values[2].toUpperCase(),
                'licenseExpiry': values[3]
              },
        patch: false);
  }

  Future<void> inviteDriver() async {
    final phone = TextEditingController();
    final licence = TextEditingController();
    final licenceClass = TextEditingController();
    final expiry = TextEditingController();
    final form = GlobalKey<FormState>();
    Map<String, dynamic>? selected;
    bool searching = false;
    String? searchError;
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setDialogState) => AlertDialog(
        title: const Text('Invite driver to fleet'),
        content: SingleChildScrollView(child: Form(key: form, child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(children: [
              Expanded(child: TextFormField(
                controller: phone,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(labelText: 'Registered Driver mobile number'),
                onChanged: (_) => setDialogState(() { selected = null; searchError = null; }),
                validator: (value) => value == null || value.trim().isEmpty ? 'Enter a mobile number' : null,
              )),
              const SizedBox(width: 8),
              IconButton(
                tooltip: 'Search eligible Drivers',
                onPressed: searching ? null : () async {
                  if (phone.text.trim().isEmpty) {
                    setDialogState(() => searchError = 'Enter a registered mobile number first.');
                    return;
                  }
                  setDialogState(() { searching = true; searchError = null; selected = null; });
                  try {
                    final match = await ApiService.findEligibleDriver(widget.token, phone.text.trim());
                    setDialogState(() {
                      selected = match;
                      if (match == null) searchError = 'No active, verified and unassigned Driver account matches this number.';
                    });
                  } catch (error) {
                    setDialogState(() => searchError = error.toString().replaceFirst('Exception: ', ''));
                  } finally {
                    setDialogState(() => searching = false);
                  }
                },
                icon: searching
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.search),
              ),
            ]),
            if (selected != null)
              Card(color: Theme.of(ctx).colorScheme.primaryContainer, child: ListTile(
                leading: const Icon(Icons.verified_user_outlined),
                title: Text(selected!['fullName']?.toString() ?? 'Driver'),
                subtitle: Text(selected!['phone']?.toString() ?? phone.text.trim()),
                trailing: const Icon(Icons.check_circle),
              )),
            if (searchError != null)
              Padding(padding: const EdgeInsets.only(top: 8), child: Text(searchError!, style: TextStyle(color: Theme.of(ctx).colorScheme.error))),
            const SizedBox(height: 8),
            TextFormField(controller: licence, decoration: const InputDecoration(labelText: 'Licence number'), validator: _required),
            TextFormField(controller: licenceClass, decoration: const InputDecoration(labelText: 'Licence class (LMV, HMV, HTV or LMV_HMV)'), validator: _required),
            TextFormField(controller: expiry, decoration: const InputDecoration(labelText: 'Licence expiry (YYYY-MM-DD)'), validator: _required),
            const Padding(padding: EdgeInsets.only(top: 10), child: Text('The Driver must accept this invitation before the account is linked to your fleet.', style: TextStyle(fontSize: 12))),
          ],
        ))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () {
            if (selected != null && form.currentState!.validate()) {
              Navigator.pop(ctx, {
                'userId': selected!['id'],
                'licenseNumber': licence.text.trim(),
                'licenseType': licenceClass.text.trim().toUpperCase(),
                'licenseExpiry': expiry.text.trim(),
              });
            } else if (selected == null) {
              setDialogState(() => searchError = 'Search and select an eligible Driver before sending the invitation.');
            }
          }, child: const Text('Send invitation')),
        ],
      )),
    );
    phone.dispose();
    licence.dispose();
    licenceClass.dispose();
    expiry.dispose();
    if (result == null || !mounted) return;
    await change('/drivers', result, patch: false,
        successMessage: 'Invitation sent. The Driver must accept to join your fleet.');
  }

  String? _required(String? value) => value == null || value.trim().isEmpty ? 'Required' : null;

  Future<void> pair(String id) async {
    try {
      final drivers =
          await ApiService.records(widget.token, '/providers/me/drivers');
      final free = drivers.where((d) =>
          d['availability'] == 'AVAILABLE' &&
          d['verificationStatus'] == 'VERIFIED' &&
          d['assignedVehicleId'] == null);
      if (!mounted) return;
      final selected = await showDialog<String>(
          context: context,
          builder: (ctx) =>
              SimpleDialog(title: const Text('Pair driver'), children: [
                if (free.isEmpty)
                  const ListTile(
                      title: Text('No verified unpaired drivers available.')),
                for (final d in free)
                  ListTile(
                      title: Text(d['userId'] is Map
                          ? d['userId']['fullName']
                          : d['licenseNumber']),
                      onTap: () => Navigator.pop(ctx, d['id']))
              ]));
      if (selected != null && mounted)
        await change('/vehicles/$id/assign-driver/$selected', {}, patch: false);
    } catch (e) {
      if (mounted)
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  Widget record(Map<String, dynamic> r) {
    final path = widget.path;
    final request =
        r['transportRequestId'] is Map ? r['transportRequestId'] : r;
    final status = r['status'] ?? '';
    final id = r['id'] ?? r['_id'];
    final title = r['invoiceNumber'] ??
        r['fullName'] ??
        (r['userId'] is Map ? r['userId']['fullName'] : null) ??
        r['registrationNumber'] ??
        request['cropName'] ??
        r['eventType'] ??
        widget.title;
    final details = [
      if (request['pickupLocation'] is Map)
        "${request['pickupLocation']['address']} to ${request['destination']?['address']}",
      if (request['quantityTonnes'] != null) "${request['quantityTonnes']} t",
      if (request['deliveryDeadline'] != null)
        "Due ${request['deliveryDeadline']}",
      if (r['proposedPrice'] != null) "INR ${r['proposedPrice']}",
      if (r['totalAmount'] != null) "INR ${r['totalAmount']}",
      if (r['providerId'] is Map) r['providerId']['companyName'],
      if (r['estimatedPickupDate'] != null)
        "Pickup: ${r['estimatedPickupDate']}",
      if (r['estimatedDeliveryDate'] != null)
        "Delivery: ${r['estimatedDeliveryDate']}",
      r['role'],
      r['phone'],
      r['vehicleType'],
      r['licenseNumber'],
      r['licenseExpiry'],
      r['verificationStatus'],
      r['availability'],
      r['description'],
      r['notes'],
      r['occurredAt'] ?? r['createdAt']
    ].where((v) => v != null && v != '').join('  |  ');
    return Card(
        child: Padding(
            padding: const EdgeInsets.all(12),
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('$title  $status',
                  style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 6),
              Text(details),
              if (path == '/users' && r['role'] == 'DRIVER')
                SelectableText('Account ID: $id'),
              if (path == '/users' &&
                  ['FARMER', 'AGENT', 'DRIVER'].contains(r['role']))
                PopupMenuButton<String>(
                    tooltip: 'Assign role',
                    onSelected: (value) =>
                        change('/users/$id/role', {'role': value}),
                    itemBuilder: (_) => [
                          for (final role in ['FARMER', 'AGENT', 'DRIVER'])
                            if (role != r['role'])
                              PopupMenuItem(value: role, child: Text(role))
                        ],
                    child: const Padding(
                        padding: EdgeInsets.all(10),
                        child: Text('Assign role'))),
              if (path == '/drivers' && r['verificationStatus'] == 'PENDING')
                TextButton(
                    onPressed: () => change('/drivers/$id/verify', {}),
                    child: const Text('Confirm licence verification')),
              if (path == '/vehicles' &&
                  widget.role == 'AGENT' &&
                  (status == 'AVAILABLE' || status == 'ASSIGNED') &&
                  r['assignedDriverId'] == null)
                TextButton(
                    onPressed: () => pair(id),
                    child: const Text('Pair driver')),
              if (path == '/transport-requests' && widget.role == 'AGENT')
                TextButton(
                    onPressed: () => quote(r),
                    child: const Text('Send quotation')),
              if (path == '/quotations' && status == 'PENDING')
                Wrap(children: [
                  if (widget.role == 'AGENT')
                    TextButton(
                        onPressed: () => quote(r),
                        child: const Text('Edit quote')),
                  for (final action in widget.role == 'FARMER'
                      ? ['ACCEPTED', 'REJECTED']
                      : widget.role == 'AGENT'
                          ? ['WITHDRAWN']
                          : <String>[])
                    TextButton(
                        onPressed: () => change(
                            '/quotations/$id/status', {'status': action}),
                        child: Text(const {
                          'ACCEPTED': 'Accept and book',
                          'REJECTED': 'Reject',
                          'WITHDRAWN': 'Withdraw'
                        }[action]!)),
                ]),
              if (path == '/users' &&
                  !['ADMIN', 'SUPER_ADMIN'].contains(r['role']) &&
                  status != 'PENDING_VERIFICATION')
                TextButton(
                    onPressed: () => change('/users/$id/status', {
                          'status': status == 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
                        }),
                    child: Text(status == 'ACTIVE'
                        ? 'Suspend access'
                        : 'Activate account')),
            ])));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
      appBar: AppBar(title: Text(widget.title), actions: [
        if (widget.role == 'AGENT' &&
            ['/vehicles', '/providers/me/drivers'].contains(widget.path))
          IconButton(
              onPressed: addFleetMember,
              tooltip: 'Add',
              icon: const Icon(Icons.add)),
        IconButton(onPressed: reload, icon: const Icon(Icons.refresh))
      ]),
      body: FutureBuilder<List<Map<String, dynamic>>>(
          future: rows,
          builder: (context, snapshot) {
            if (snapshot.hasError)
              return Center(
                  child: TextButton(
                      onPressed: reload,
                      child: Text('${snapshot.error}\nRetry')));
            if (saving || snapshot.connectionState != ConnectionState.done)
              return const Center(child: CircularProgressIndicator());
            final data = snapshot.requireData;
            if (data.isEmpty)
              return const Center(child: Text('No records yet'));
            return ListView.builder(
                padding: const EdgeInsets.all(12),
                itemCount: data.length,
                itemBuilder: (_, i) => record(data[i]));
          }));
}
