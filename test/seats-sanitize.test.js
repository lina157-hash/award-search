const test = require('node:test');
const assert = require('node:assert');
const { normalizeAvailability, normalizeTrips } = require('../lib/seats');

// seats.aero's fields end up in the page's HTML, so odd values are dropped before they leave the server.
test('availability rows keep only well-formed codes, dates, sources and numbers', () => {
  const ok = normalizeAvailability({ ID: 'x', Date: '2027-01-10', Source: 'aeroplan', Route: { OriginAirport: 'TPE', DestinationAirport: 'NRT', Distance: '1330' }, JAvailable: true, JMileageCost: '99000', JRemainingSeats: '2' });
  assert.deepStrictEqual([ok.date, ok.source, ok.origin, ok.destination, ok.distance, ok.cabins.J.seats], ['2027-01-10', 'aeroplan', 'TPE', 'NRT', 1330, 2]);
  const bad = normalizeAvailability({ ID: 'y', Date: '<img src=x>', Source: '" onfocus=alert(1) "', Route: { OriginAirport: '<b>', DestinationAirport: 'NRT"' }, JAvailable: true, JMileageCost: 1, JRemainingSeats: '<svg onload=1>' });
  assert.deepStrictEqual([bad.date, bad.source, bad.origin, bad.destination, bad.cabins.J.seats], ['', '', '', '', null]);
});

test('trips keep only https booking links and well-formed times and numbers', () => {
  const t = normalizeTrips({
    booking_links: [{ label: 'Aeroplan', link: 'https://www.aircanada.com/aeroplan' }, { label: 'x', link: 'javascript:alert(1)' }, { label: 'y', link: 'http://example.com' }, null],
    data: [{ ID: 't', Cabin: 'business', MileageCost: 99000, RemainingSeats: '<i>', Stops: '1', DepartsAt: '2027-01-10T09:40:00Z', ArrivesAt: '<img ', Source: 'aeroplan',
      AvailabilitySegments: [{ Order: 0, FlightNumber: 'NH 852', OriginAirport: 'TPE', DestinationAirport: 'NRT"x', DepartsAt: '2027-01-10T09:40:00Z', ArrivesAt: '2027-01-10T13:55:00+09:00', Distance: '1330' }] }],
  });
  assert.deepStrictEqual(t.bookingLinks.map((l) => l.link), ['https://www.aircanada.com/aeroplan']);
  const [trip] = t.trips;
  assert.deepStrictEqual([trip.seats, trip.stops, trip.departsAt, trip.arrivesAt], [null, 1, '2027-01-10T09:40:00Z', '']);
  assert.deepStrictEqual([trip.segments[0].from, trip.segments[0].to, trip.segments[0].arrivesAt, trip.segments[0].distance], ['TPE', '', '2027-01-10T13:55:00+09:00', 1330]);
});
