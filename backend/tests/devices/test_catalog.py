from insteon_ui.devices import catalog


def test_exact_lookups():
    assert catalog.identify(0x01, 0x20).model == "2477D"
    assert catalog.identify(0x01, 0x20).category == catalog.DIMMER
    assert catalog.identify(0x02, 0x2A).model == "2477S"
    assert catalog.identify(0x02, 0x2A).category == catalog.SWITCH
    assert catalog.identify(0x02, 0x2C).category == catalog.KEYPAD
    assert catalog.identify(0x01, 0x09).category == catalog.KEYPAD  # keypad dimmer
    assert catalog.identify(0x05, 0x08).model == "2441TH"
    assert catalog.identify(0x07, 0x00).category == catalog.IOLINC
    assert catalog.identify(0x10, 0x0A).description == "Smoke Bridge"
    assert catalog.identify(0x01, 0x2E).category == catalog.FANLINC


def test_devcat_fallback():
    # unknown subcat resolves to the devcat default
    p = catalog.identify(0x01, 0xEE)
    assert p.category == catalog.DIMMER
    p2 = catalog.identify(0x02, 0xEE)
    assert p2.category == catalog.SWITCH
    p3 = catalog.identify(0x03, 0xEE)
    assert p3.category == catalog.PLM


def test_unknown_devcat():
    p = catalog.identify(0xAB, 0xCD)
    assert p.category == catalog.UNKNOWN


def test_functional_model():
    assert catalog.functional_model(catalog.identify(0x01, 0x20)) == "2477D"
    assert catalog.functional_model(catalog.identify(0x02, 0x2C)) == "2487S"
    assert catalog.functional_model(catalog.identify(0x03, 0x2B)) == "2413U"
    assert catalog.functional_model(catalog.identify(0x02, 0x08)) == "2477S"  # outlet
    # a category we don't control yet -> generic
    assert catalog.functional_model(catalog.identify(0x05, 0x08)) == "generic"
    assert catalog.functional_model(catalog.identify(0x10, 0x01)) == "generic"
