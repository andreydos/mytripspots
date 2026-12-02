"""Rate limiter middleware: only GraphQL is tracked; arbitrary paths must not allocate windows."""

import main
from conftest import TEST_AUTH_HEADER


def test_arbitrary_paths_do_not_grow_rate_windows(client):
    main.rate_windows.clear()
    for i in range(300):
        client.get(f"/scan-{i}")
    assert len(main.rate_windows) == 0


def test_graphql_post_is_rate_limited(client):
    main.rate_windows.clear()
    query = {"query": "{ __typename }"}
    last_status = 200
    for _ in range(65):
        last_status = client.post("/graphql", json=query, headers=TEST_AUTH_HEADER).status_code
    assert last_status == 429