// 機票搜索雷達 國泰查詢外掛: the pure part of the Cathay search, run in the page's own world on book.cathaypacific.com
// (cx-main.js) and in our tests (test/cxext.test.js). It reads Cathay's own award-availability answer into plain rows;
// it never logs in and never sees a password.
//
// The request flow, the answer's shape and the booking-class table come from AwardBuddy's src/programs/cx.js
// (https://github.com/kevchentw/awardbuddy, MIT License, Copyright (c) 2026 Kuan-Yin Chen); see NOTICE.md.
/* eslint-disable no-var */
(function (root) {
  var CX_AVAILABILITY = 'https://book.cathaypacific.com/CathayPacificAwardV3/dyn/air/booking/availability';
  var CX_MILES_INFO = 'https://api.cathaypacific.com/redibe/milesInfo/v2.0';
  var CX_AWARD_PAGE = 'https://www.cathaypacific.com/cx/en_HK/book-a-trip/redeem-flights/redeem-flight-awards.html';
  var CX_REDIBE = 'https://api.cathaypacific.com/redibe/IBEFacade';

  // The page that opens a Cathay award search for one route and day; Cathay sends it on to book.cathaypacific.com,
  // whose page carries the session (window.requestParams). date is YYYY-MM-DD.
  function cxSessionUrl(origin, dest, date) {
    var p = new URLSearchParams({
      ACTION: 'RED_AWARD_SEARCH',
      ENTRYPOINT: CX_AWARD_PAGE,
      ENTRYLANGUAGE: 'en',
      ENTRYCOUNTRY: 'HK',
      RETURNURL: CX_AWARD_PAGE,
      ERRORURL: 'https://www.cathaypacific.com/cx/en_HK/book-a-trip/redeem-flights/redeem-flight-awards.handler.html',
      LOGINURL: 'https://www.cathaypacific.com/cx/en_HK/sign-in.html',
      CABINCLASS: 'Y',
      ADULT: '1',
      CHILD: '0',
      DISCOUNTCODE: '',
      FLEXIBLEDATE: 'true',
      BRAND: 'CX',
      'ORIGIN[1]': origin,
      'DESTINATION[1]': dest,
      'DEPARTUREDATE[1]': String(date).replace(/-/g, ''),
    });
    return CX_REDIBE + '?' + p;
  }

  // The session's form fields with one route and day in place of the one it was opened with.
  function cxBuildParams(requestParams, origin, destination, date) {
    var p = Object.assign({}, requestParams);
    p.B_LOCATION_1 = origin;
    p.E_LOCATION_1 = destination;
    p.B_DATE_1 = String(date).replace(/-/g, '') + '0000';
    p.ADULT = '1';
    p.CHILD = '0';
    delete p.ENCT; delete p.SERVICE_ID; delete p.DIRECT_LOGIN; delete p.ENC;
    return new URLSearchParams(p).toString();
  }

  // The requestParams JSON a book.cathaypacific.com page writes into an inline script.
  function cxExtractParams(html) {
    var m = String(html || '').match(/requestParams = JSON\.parse\(JSON\.stringify\('([^']+)/);
    if (!m) return null;
    try { return JSON.parse(m[1]); } catch (e) { return null; }
  }

  // Fare family → cabin; N is Cathay's premium economy (our W).
  var FAMILY_CABIN = { ECOSTD: 'Y', PEYSTD: 'N', BUSSTD: 'J', FSTSTD: 'F', FIRFAM: 'F', FIRFST: 'F' };

  // One day's availability answer → [{ date, origin, destination, segs, cabins: { F, J, N, Y: seats or null }, miles: {},
  // rbds, duration (minutes) }], one per itinerary with any award seat.
  function cxParseResponse(data, origin, destination, date) {
    var bom = data;
    if (data && data.pageBom) { try { bom = JSON.parse(data.pageBom); } catch (e) { return []; } }
    var av = bom && bom.modelObject && bom.modelObject.availabilities;
    var upsell = av && av.upsell;
    var flights = upsell && upsell.bounds && upsell.bounds[0] && upsell.bounds[0].flights;
    if (!flights || !flights.length) return [];
    var recoRbds = {};
    Object.values(upsell.recommendations || {}).forEach(function (reco) {
      var segs = reco.rbdsPerBound && reco.rbdsPerBound[0] && reco.rbdsPerBound[0].segmentRBDs;
      recoRbds[reco.id] = Object.values(segs || {}).map(function (r) { return r.code; });
    });
    var flightCabins = {};
    var flightRbds = {};
    Object.values(upsell.associations || {}).forEach(function (assoc) {
      var b = assoc.boundAssociations && assoc.boundAssociations[0];
      if (!b || !b.lsa) return;
      var fam = String(b.fareFamily || '');
      var cabin = FAMILY_CABIN[fam] || (fam.indexOf('FIR') >= 0 ? 'F' : null);
      if (!cabin) return;
      if (!flightCabins[b.flightId]) flightCabins[b.flightId] = { F: null, J: null, N: null, Y: null };
      flightCabins[b.flightId][cabin] = b.lsa;
      (flightRbds[b.flightId] = flightRbds[b.flightId] || {})[cabin] = recoRbds[assoc.recoId] || [];
    });
    var out = [];
    flights.forEach(function (flight) {
      var cabins = flightCabins[flight.id];
      if (!cabins || !Object.values(cabins).some(function (v) { return v !== null; })) return;
      var segs = (flight.segments || []).map(function (seg) {
        var fi = seg.flightIdentifier || {};
        return {
          airline: fi.marketingAirline,
          flight: fi.marketingAirline + fi.flightNumber,
          origin: String(seg.originLocation || '').replace(/^[^_]*_/, ''),
          destination: String(seg.destinationLocation || '').replace(/^[^_]*_/, ''),
          dep: fi.originDate,
          arr: seg.destinationDate,
        };
      });
      out.push({ date: date, origin: origin, destination: destination, segs: segs, cabins: cabins, miles: {}, rbds: flightRbds[flight.id], duration: Math.round((flight.duration || 0) / 60000) });
    });
    return out;
  }

  // Miles come from Cathay's milesInfo service, keyed by airports, carriers and the cabin of each segment.
  var MILES_CABIN = { F: 'FIR', J: 'BUS', N: 'PEY', Y: 'ECO' };
  var CABIN_ORDER = ['F', 'J', 'N', 'Y'];
  // Award booking class → cabin per marketing carrier (Cathay's own partner table).
  var RBD_CABIN = {};
  Object.entries({
    CX: 'F:Z,J:U,N:T,Y:X', '4C': 'J:U,N:R,Y:T', '4M': 'J:U,N:R,Y:T', '9W': 'F:R,J:D,Y:X',
    AA: 'F:Z,J:U,N:X,Y:T', AB: 'J:U,Y:X', AE: 'F:Z,J:U,N:X,Y:T', AS: 'F:AE,N:Z,Y:WT',
    AT: 'J:U,Y:X', AX: 'F:Z,J:U,N:X,Y:T', AY: 'J:U,Y:X', BA: 'F:Z,J:U,N:P,Y:X', BI: 'J:I,Y:P',
    CA: 'F:O,J:I,Y:X', EI: 'J:U,Y:T', FJ: 'J:U,Y:X', GF: 'J:P,Y:T', HG: 'J:U,Y:X', IB: 'J:U,Y:X',
    IT: 'J:U,Y:X', JC: 'F:Z,J:U,Y:S', JJ: 'J:U,N:R,Y:T', JL: 'F:ZA,J:U,Y:ST', JO: 'F:Z,J:U,Y:S',
    KA: 'F:Z,J:U,Y:X', LA: 'J:U,N:R,Y:T', LP: 'J:U,N:R,Y:T', LU: 'J:U,N:R,Y:T', MA: 'J:R,Y:X',
    MH: 'J:U,Y:X', MU: 'F:A,J:D,Y:I', MX: 'J:U,Y:X', NU: 'F:Z,J:U,Y:ST', QF: 'F:P,J:U,N:Z,Y:X',
    QR: 'F:Z,J:U,Y:X', RJ: 'J:U,Y:X', S7: 'J:U,Y:E', UL: 'J:U,Y:X', WY: 'F:A,J:U,Y:X',
    XL: 'J:U,N:R,Y:T', XM: 'F:Z,J:U,Y:S', ZH: 'F:O,J:I,Y:X',
  }).forEach(function (e) {
    var map = {};
    e[1].split(',').forEach(function (part) {
      var x = part.split(':');
      x[1].split('').forEach(function (code) { map[code] = x[0]; });
    });
    RBD_CABIN[e[0]] = map;
  });

  // "NRT:HKG:BOS_CX:CX_STD_ECO:ECO": one cabin per segment.
  function cxMilesKey(segs, segCabins) {
    var airports = [segs[0].origin].concat(segs.map(function (s) { return s.destination; })).join(':');
    var airlines = segs.map(function (s) { return s.airline; }).join(':');
    return airports + '_' + airlines + '_STD_' + segCabins.map(function (c) { return MILES_CABIN[c]; }).join(':');
  }
  // Keys to try, best first, for a fare in `cabin`: a segment whose booking class isn't in the table may sit lower.
  function cxMilesCandidates(segs, cabin, rbds) {
    var lower = CABIN_ORDER.slice(CABIN_ORDER.indexOf(cabin));
    var combos = [[]];
    segs.forEach(function (seg, i) {
      var known = RBD_CABIN[seg.airline] && RBD_CABIN[seg.airline][(rbds || [])[i]];
      var options = known ? [known] : lower;
      var next = [];
      combos.forEach(function (c) { options.forEach(function (o) { next.push(c.concat([o])); }); });
      combos = next;
    });
    return combos.map(function (c) { return cxMilesKey(segs, c); });
  }
  // Fill each row's miles from a milesInfo answer ({ key: miles }, -1 = no such combination).
  function cxApplyMiles(rows, info) {
    rows.forEach(function (r) {
      Object.keys(r.cabins).forEach(function (cabin) {
        if (r.cabins[cabin] === null) return;
        var keys = cxMilesCandidates(r.segs, cabin, r.rbds && r.rbds[cabin]);
        for (var i = 0; i < keys.length; i++) {
          if (info[keys[i]] > 0) { r.miles[cabin] = info[keys[i]]; return; }
        }
      });
      delete r.rbds;
    });
    return rows;
  }
  // Every key the rows need, for one milesInfo call.
  function cxMilesKeys(rows) {
    var all = [];
    rows.forEach(function (r) {
      Object.keys(r.cabins).forEach(function (cabin) {
        if (r.cabins[cabin] === null) return;
        cxMilesCandidates(r.segs, cabin, r.rbds && r.rbds[cabin]).forEach(function (k) { if (all.indexOf(k) < 0) all.push(k); });
      });
    });
    return all;
  }

  var api = { CX_AVAILABILITY: CX_AVAILABILITY, CX_MILES_INFO: CX_MILES_INFO, cxSessionUrl: cxSessionUrl, cxBuildParams: cxBuildParams, cxExtractParams: cxExtractParams, cxParseResponse: cxParseResponse, cxMilesKey: cxMilesKey, cxMilesCandidates: cxMilesCandidates, cxApplyMiles: cxApplyMiles, cxMilesKeys: cxMilesKeys };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ASR_CX = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
