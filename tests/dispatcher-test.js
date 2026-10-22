/* eslint-disable max-classes-per-file */

'use strict';

const path = require('path');
const mockRequire = require('mock-require');

const assert = require('assert');
const sinon = require('sinon');

const Log = require('@janiscommerce/log');

const { API, APIError, Dispatcher } = require('../lib');
const Fetcher = require('../lib/fetcher');

/* eslint-disable prefer-arrow-callback */

describe('Dispatcher', () => {

	let httpCode;
	let responseBody;
	let responseHeader;
	let responseHeaders;
	let responseCookie;
	let responseCookies;

	let extraProcess = () => {};

	afterEach(() => {
		httpCode = undefined;
		responseBody = undefined;
		responseHeader = undefined;
		responseHeaders = undefined;
		responseCookie = undefined;
		responseCookies = undefined;
		extraProcess = () => {};
	});

	const responseSetters = api => {
		if(httpCode)
			api.setCode(httpCode);

		if(responseHeader)
			api.setHeader(responseHeader.name, responseHeader.value);

		if(responseHeaders)
			api.setHeaders(responseHeaders);

		if(responseCookie)
			api.setCookie(responseCookie.name, responseCookie.value);

		if(responseCookies)
			api.setCookies(responseCookies);

		if(responseBody)
			api.setBody(responseBody);
	};

	const NoClass = { foo: 'bar' };

	class NoProcessMethod {}

	class NoProcess extends API {}

	class ValidProcess extends API {
		async process() {
			extraProcess(this);
			responseSetters(this);
		}
	}

	class ValidateOk extends ValidProcess {
		async validate() {
			return true;
		}
	}

	class ValidateRejectsDefault extends ValidProcess {
		async validate() {
			throw new Error();
		}
	}

	class ValidateRejects extends ValidProcess {
		async validate() {
			throw new Error('some data invalid');
		}
	}

	class ValidateRejectsCustomCode extends ValidProcess {
		async validate() {
			responseSetters(this);
			throw new Error();
		}
	}

	class Struct extends ValidProcess {
		get struct() {
			return { foo: 'string' };
		}
	}

	class StructMultiple extends ValidProcess {
		get struct() {
			return [{ foo: 'string', bar: 'number' }];
		}
	}

	class ProcessRejects extends API {
		async process() {
			throw new Error('some internal error');
		}
	}

	class ProcessRejectsBody extends API {
		async process() {
			const error = new Error('some internal error');
			error.body = { foo: 'bar' };
			throw error;
		}
	}

	class ProcessRejectsWithVariables extends API {
		async process() {
			const error = new Error('some internal error');
			error.messageVariables = { foo: 'bar' };
			throw error;
		}
	}

	class ProcessRejectsDefault extends API {
		async process() {
			throw new Error();
		}
	}

	class ProcessRejectsCustomCode extends API {
		async process() {
			responseSetters(this);
			throw new Error();
		}
	}

	class LogsEnabled extends ValidProcess {
		get shouldCreateLog() {
			return true;
		}
	}

	class LogsDisabled extends ValidProcess {
		get shouldCreateLog() {
			return false;
		}
	}

	class LogsMinimal extends ValidProcess {
		get shouldCreateLog() {
			return true;
		}

		get shouldLogRequestHeaders() {
			return false;
		}

		get shouldLogRequestData() {
			return false;
		}

		get shouldLogResponseBody() {
			return false;
		}
	}

	class LogsAsCore extends LogsMinimal {
		get shouldLogAsCore() {
			return true;
		}
	}

	const mock = (endpoint, classContent) => {
		mockRequire(path.join(Fetcher.apiPath, endpoint), classContent);
	};

	beforeEach(() => {
		mock('invalid-api-class-endpoint/list', NoClass);
		mock('no-process-method/list', NoProcessMethod);
		mock('no-process-endpoint/list', NoProcess);
		mock('validate-rejects-endpoint/put', ValidateRejects);
		mock('validate-rejects-default-message-endpoint/post', ValidateRejectsDefault);
		mock('validate-rejects-custom-code-endpoint/post', ValidateRejectsCustomCode);
		mock('process-rejects-endpoint/post', ProcessRejects);
		mock('process-rejects-body-endpoint/post', ProcessRejectsBody);
		mock('process-rejects-with-variables-endpoint/post', ProcessRejectsWithVariables);
		mock('process-rejects-default-message-endpoint/post', ProcessRejectsDefault);
		mock('process-rejects-custom-code-endpoint/post', ProcessRejectsCustomCode);
		mock('struct-endpoint/list', Struct);
		mock('struct-multiple-endpoint/list', StructMultiple);
		mock('validate-correctly-endpoint/list', ValidateOk);
		mock('valid-endpoint/list', ValidProcess);
		mock('valid-endpoint/get', ValidProcess);
		mock('logs-enabled/list', LogsEnabled);
		mock('logs-enabled/get', LogsEnabled);
		mock('logs-disabled/list', LogsDisabled);
		mock('logs-disabled/get', LogsDisabled);
		mock('logs-minimal/list', LogsMinimal);
		mock('logs-minimal/get', LogsMinimal);
		mock('logs-as-core/list', LogsAsCore);
		mock('logs-as-core/get', LogsAsCore);
		sinon.stub(Log, 'add').resolves();
		sinon.stub(Log, 'addCore').resolves();
	});

	afterEach(() => {
		delete process.env.MS_PATH;
		mockRequire.stopAll();
		sinon.restore();
	});

	const test = async (myApiData, code, headers = {}, cookies = {}) => {
		const myApi = new Dispatcher(myApiData);
		const result = await myApi.dispatch();

		assert.deepStrictEqual(result.code, code, `Error in expected response HTTP Code ${code} !== ${result.code}`);
		assert.deepStrictEqual(result.headers, headers, 'Error in expected response headers');
		assert.deepStrictEqual(result.cookies, cookies, 'Error in expected response cookies');
	};

	context('invalid data received', () => {

		const testConstructorReject = (APIErrorCode, requestData) => {
			assert.throws(() => {
				new Dispatcher(requestData);
			}, {
				name: 'APIError',
				code: APIErrorCode
			});
		};

		const noStrings = [
			1,
			true,
			{ foo: 'bar' },
			['foo', 'bar']
		];

		const noObjects = [
			1,
			true,
			'foo',
			['foo', 'bar']
		];

		it('Should reject when no request data given', () => {
			testConstructorReject(APIError.codes.INVALID_REQUEST_DATA);
		});

		it('Should reject when no object request data received', () => {
			noObjects.forEach(requestData => testConstructorReject(APIError.codes.INVALID_REQUEST_DATA, requestData));
		});

		it('Should reject when no endpoint given', () => {
			testConstructorReject(APIError.codes.INVALID_ENDPOINT, {});
		});

		it('Should reject when invalid method given', () => {
			const endpoint = 'valid/endpoint';
			noStrings.forEach(method => testConstructorReject(APIError.codes.INVALID_METHOD, { endpoint, method }));
		});

		it('Should reject when invalid headers given', () => {
			const endpoint = 'valid/endpoint';
			noObjects.forEach(headers => testConstructorReject(APIError.codes.INVALID_HEADERS, { endpoint, headers }));
		});

		it('Should reject when invalid cookies given', () => {
			const endpoint = 'valid/endpoint';
			noObjects.forEach(cookies => testConstructorReject(APIError.codes.INVALID_COOKIES, { endpoint, cookies }));
		});

		it('Should reject when invalid authentication data given', () => {
			const endpoint = 'valid/endpoint';
			noObjects.forEach(authenticationData => testConstructorReject(APIError.codes.INVALID_AUTHENTICATION_DATA, { endpoint, authenticationData }));
		});

		it('Should reject when invalid sourceIp given', () => {
			const endpoint = 'valid/endpoint';
			noStrings.forEach(sourceIp => testConstructorReject(APIError.codes.INVALID_SOURCE_IP, { endpoint, sourceIp }));
		});
	});

	context('5xx errors', () => {

		it('Should return code 500 when api file hasn\'t a class', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/invalid-api-class-endpoint'
			}), {
				message: /APIController is not a constructor/
			});
		});

		it('Should return code 500 when api does not have a process method', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/no-process-method'
			}), {
				body: {
					message: 'API \'NoProcessMethod\' Method \'process\' not found'
				}
			});
		});

		it('Should return code 500 when api file found but api object has not a process method', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/no-process-endpoint'
			}), {
				statusCode: 500,
				body: {
					message: 'Missing implementation for API.process'
				}
			});
		});

		it('Should return code 500 when api process method throw an internal server error', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/process-rejects-endpoint',
				method: 'post'
			}), {
				statusCode: 500,
				body: {
					message: 'some internal error'
				}
			});
		});

		it('Should return code 500 when api process method throw an internal server error - default message', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/process-rejects-default-message-endpoint',
				method: 'post'
			}), {
				statusCode: 500,
				body: {
					message: 'Internal server error'
				}
			});
		});

		it('Should return a custom HTTP Code and default message when code given', async function() {

			httpCode = 501;

			await assert.rejects(() => test({
				endpoint: 'api/process-rejects-custom-code-endpoint',
				method: 'post'
			}), {
				statusCode: 501,
				body: {
					message: 'Internal server error'
				}
			});
		});

		it('Should use error.body as response body if it is defined', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/process-rejects-body-endpoint',
				method: 'post'
			}), {
				statusCode: 500,
				body: {
					foo: 'bar'
				}
			});
		});

		it('Should use error.message and error.messageVariables as response body if it is defined', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/process-rejects-with-variables-endpoint',
				method: 'post'
			}), {
				statusCode: 500,
				body: {
					message: 'some internal error',
					messageVariables: {
						foo: 'bar'
					}
				}
			});
		});
	});

	context('4xx errors', () => {

		it('Should return code 404 when api file not found', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/unknown-endpoint'
			}), {
				statusCode: 404
			});
		});

		it('Should return code 400 when api validate method throw a data invalid', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/validate-rejects-endpoint',
				method: 'put'
			}), {
				statusCode: 400,
				body: {
					message: 'some data invalid'
				}
			});
		});

		it('Should return code 400 when api validate method throw a data invalid - default message', async function() {
			await assert.rejects(() => test({
				endpoint: 'api/validate-rejects-default-message-endpoint',
				method: 'post'
			}), {
				statusCode: 400,
				body: {
					message: 'Invalid data'
				}
			});
		});

		it('Should response with custom HTTP Code and default message when validate fails and code given', async function() {

			httpCode = 401;

			await assert.rejects(() => test({
				endpoint: 'api/validate-rejects-custom-code-endpoint',
				method: 'post'
			}), {
				statusCode: 401,
				body: {
					message: 'Invalid data'
				}
			});
		});

		it('Should return code 400 when api data is invalid against struct', async function() {

			await assert.rejects(() => test({
				endpoint: 'api/struct-endpoint'
			}), {
				statusCode: 400,
				body: {
					message: 'Expected a value of type `{foo}` but received `undefined`.'
				}
			});

			await assert.rejects(() => test({
				endpoint: 'api/struct-endpoint',
				data: { foo: 'bar', unknownField: '123' }
			}), {
				statusCode: 400,
				body: {
					message: 'Expected a value of type `undefined` for `unknownField` but received `"123"`.'
				}
			});

		});

		it('Should return code 400 when api data is invalid against struct multiple', async function() {

			await assert.rejects(() => test({
				endpoint: 'api/struct-multiple-endpoint',
				data: { foo: '123' }
			}), {
				statusCode: 400,
				body: {
					message: 'Expected a value of type `number` for `bar` but received `undefined`.'
				}
			});

			await assert.rejects(() => test({
				endpoint: 'api/struct-multiple-endpoint',
				data: { bar: 123 }
			}), {
				statusCode: 400,
				body: {
					message: 'Expected a value of type `string` for `foo` but received `undefined`.'
				}
			});
		});
	});

	context('2xx responses', () => {

		it('Should return code 200 when api validates correctly', async function() {
			await test({
				endpoint: 'api/validate-correctly-endpoint'
			}, 200);
		});

		extraProcess = api => {
			assert.deepStrictEqual(api.data, {
				foo: 'foo',
				bar: ['bar'],
				baz: [{ test: 'test', numField: 123 }],
				nullField: null
			});
		};

		it('Should return code 200 when api validates correctly & apply trim to data', async function() {

			extraProcess = api => {
				assert.deepStrictEqual(api.data, {
					foo: 'foo',
					bar: ['bar'],
					baz: [{ test: 'test', numField: 123 }],
					nullField: null
				});
			};

			await test({
				endpoint: 'api/valid-endpoint',
				data: {
					foo: '   foo  ',
					bar: [' bar  '],
					baz: [{ test: 'test ', numField: 123 }],
					nullField: null
				}
			}, 200);
		});

		it('Should return code 200 when api validates correctly the struct', async function() {
			await test({
				endpoint: 'api/struct-endpoint',
				data: { foo: 'bar' }
			}, 200);
		});

		it('Should return code 200 when api has no validate method', async function() {
			await test({
				endpoint: 'api/valid-endpoint'
			}, 200);
		});

		it('Should return api requestData with getters', async function() {

			extraProcess = api => {

				assert.deepStrictEqual(api.endpoint, 'valid-endpoint/10');
				assert.deepStrictEqual(api.pathParameters, ['10']);
				assert.deepStrictEqual(api.headers, { 'my-header': 'foo' });
				assert.deepStrictEqual(api.cookies, { 'my-cookie': 'bar' });
				assert.deepStrictEqual(api.sourceIp, '203.0.113.10');
				assert.deepStrictEqual(api.session.clientCode, 'fizzmod');
				assert.deepStrictEqual(api.data, { foo: 'bar' });
				assert.deepStrictEqual(api.rawData, JSON.stringify({ foo: 'bar' }));
			};

			await test({
				endpoint: 'api/valid-endpoint/10',
				headers: { 'my-header': 'foo' },
				cookies: { 'my-cookie': 'bar' },
				sourceIp: '203.0.113.10',
				authenticationData: { clientCode: 'fizzmod' },
				data: { foo: 'bar' },
				rawData: JSON.stringify({ foo: 'bar' })
			}, 200);
		});

		it('Should return undefined sourceIp when not received', async function() {

			extraProcess = api => {
				assert.deepStrictEqual(api.sourceIp, undefined);
			};

			await test({
				endpoint: 'api/valid-endpoint'
			}, 200);
		});

		it('Should normalize header keys to lowercase regardless of the casing received', async function() {

			extraProcess = api => {
				assert.deepStrictEqual(api.headers, {
					'x-janis-page': '3',
					'x-janis-page-size': '20',
					'my-header': 'foo'
				});
			};

			await test({
				endpoint: 'api/valid-endpoint',
				headers: {
					'x-janis-Page': '3',
					'X-Janis-Page-Size': '20',
					'My-Header': 'foo'
				}
			}, 200);
		});

		it('Should response with a custom HTTP Code when given', async function() {

			httpCode = 201;

			await test({
				endpoint: 'api/valid-endpoint'
			}, 201);
		});

		it('Should return code 200 when api response and set headers', async function() {

			responseHeaders = { 'valid-header': 123 };

			await test({
				endpoint: 'api/valid-endpoint'
			}, 200, responseHeaders);
		});

		it('Should return code 200 when api response and set an individual header', async function() {

			responseHeader = { name: 'valid-header', value: 123 };

			await test({
				endpoint: 'api/valid-endpoint'
			}, 200, { 'valid-header': 123 });
		});

		it('Should return code 200 when api response and set cookies', async function() {

			responseCookies = { 'valid-cookie': 123 };

			await test({
				endpoint: 'api/valid-endpoint'
			}, 200, {}, responseCookies);
		});

		it('Should return code 200 when api response and set an individual cookie', async function() {

			responseCookie = { name: 'valid-cookie', value: 123 };

			await test({
				endpoint: 'api/valid-endpoint'
			}, 200, {}, { 'valid-cookie': 123 });
		});

		it('Should found api when using a prefix with ENV MS_PATH', async function() {

			process.env.MS_PATH = 'my-custom-prefix';

			mock('valid-with-prefix-endpoint/list', ValidProcess, 'my-custom-prefix');

			await test({
				endpoint: 'api/valid-with-prefix-endpoint'
			}, 200);
		});

	});

	context('when an api request is executed', () => {

		const defaultApi = {
			endpoint: 'api/logs-enabled',
			headers: {
				'janis-api-key': 'foo',
				'janis-api-secret': 'bar',
				'my-header': 'sarasa'
			},
			data: { some: 'data' },
			authenticationData: { clientCode: 'fizzmod' }
		};

		const commonLog = {
			id: sinon.match.string,
			type: 'api-request',
			log: { executionTime: sinon.match.number }
		};

		it('Should log the api request with userCreated field', async () => {

			extraProcess = () => {};

			responseBody = { message: 'ok' };
			responseHeaders = { 'res-header': 'some-data' };

			await test({
				...defaultApi,
				authenticationData: { ...defaultApi.authenticationData, userId: '5e7d07d6cf27a10008fe4d23' },
				endpoint: 'api/logs-enabled/10'
			}, 200, responseHeaders);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-enabled',
				entityId: '10',
				userCreated: '5e7d07d6cf27a10008fe4d23',
				log: {
					api: {
						endpoint: 'logs-enabled/10',
						httpMethod: 'get'
					},
					request: {
						headers: {
							'my-header': 'sarasa'
						},
						data: { some: 'data' }
					},
					response: {
						code: 200,
						headers: responseHeaders,
						body: responseBody
					}
				}
			});
		});

		it('Should log the request without request data, headers and response body', async function() {

			responseBody = { message: 'ok', id: '6663117329438a003c10247a' };

			await test({
				...defaultApi,
				endpoint: 'api/logs-minimal'
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-minimal',
				entityId: '6663117329438a003c10247a',
				log: {
					api: {
						endpoint: 'logs-minimal',
						httpMethod: 'get'
					},
					request: {},
					response: {
						code: 200
					}
				}
			});
		});

		it('Should log the request adding the janis-service-name when janis-api-key was service prefix', async function() {

			responseBody = { message: 'ok' };

			await test({
				...defaultApi,
				headers: {
					'janis-api-key': 'service-vtex-catalog'
				},
				endpoint: 'api/logs-minimal'
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-minimal',
				log: {
					api: {
						endpoint: 'logs-minimal',
						httpMethod: 'get'
					},
					request: {
						'janis-service-name': 'vtex-catalog'
					},
					response: {
						code: 200
					}
				}
			});
		});

		it('Should log the request excluding the specified fields of request data and response body', async function() {

			extraProcess = api => {

				api.excludeFieldsLogRequestData = [
					'password',
					'address'
				];

				api.excludeFieldsLogResponseBody = [
					'password',
					'secretCode'
				];
			};

			responseBody = {
				message: 'ok',
				password: 'foobar',
				authData: {
					secretCode: 1,
					publicCode: 2
				}
			};

			await test({
				...defaultApi,
				data: {
					some: 'data',
					password: 'foobar',
					location: {
						address: 'Fake St. 123',
						country: 'AR'
					}
				}
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-enabled',
				log: {
					api: {
						endpoint: 'logs-enabled',
						httpMethod: 'get'
					},
					request: {
						data: {
							some: 'data',
							location: {
								country: 'AR'
							}
						}
					},
					response: {
						code: 200,
						body: {
							message: 'ok',
							authData: {
								publicCode: 2
							}
						}
					}
				}
			});
		});

		it('Should exclude one field from the log when excludeFieldsLogRequestData and excludeFieldsLogResponseBody have array patterns', async function() {

			extraProcess = api => {
				api.excludeFieldsLogRequestData = ['shipping.*.secondFactor'];
				api.excludeFieldsLogResponseBody = ['items.*.secretKey'];
			};

			responseBody = {
				message: 'ok',
				items: [{
					id: '123',
					secretKey: 'secret-value',
					name: 'Product A'
				}]
			};

			await test({
				...defaultApi,
				data: {
					orderId: 'order-123',
					shipping: [{
						id: 'ship-1',
						secondFactor: 'auth-token',
						provider: 'fedex'
					}]
				}
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-enabled',
				log: {
					api: {
						endpoint: 'logs-enabled',
						httpMethod: 'get'
					},
					request: {
						data: {
							orderId: 'order-123',
							shipping: [{
								id: 'ship-1',
								provider: 'fedex'
							}]
						}
					},
					response: {
						code: 200,
						body: {
							message: 'ok',
							items: [{
								id: '123',
								name: 'Product A'
							}]
						}
					}
				}
			});
		});

		// eslint-disable-next-line max-len
		it('Should exclude two or more fields from the log when excludeFieldsLogRequestData and excludeFieldsLogResponseBody have multiple patterns', async function() {

			extraProcess = api => {
				api.excludeFieldsLogRequestData = [
					'shipping.*.secondFactor',
					'shipping.*.addressCommerceId'
				];
				api.excludeFieldsLogResponseBody = [
					'password',
					'userData.*.email'
				];
			};

			responseBody = {
				message: 'ok',
				password: 'secret123',
				userData: [{
					id: 'user1',
					email: 'user@example.com',
					name: 'John Doe'
				}]
			};

			await test({
				...defaultApi,
				data: {
					orderId: 'order-123',
					shipping: [{
						id: 'ship-1',
						secondFactor: 'auth-token',
						addressCommerceId: 'addr-123',
						provider: 'fedex'
					}]
				}
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-enabled',
				log: {
					api: {
						endpoint: 'logs-enabled',
						httpMethod: 'get'
					},
					request: {
						data: {
							orderId: 'order-123',
							shipping: [{
								id: 'ship-1',
								provider: 'fedex'
							}]
						}
					},
					response: {
						code: 200,
						body: {
							message: 'ok',
							userData: [{
								id: 'user1',
								name: 'John Doe'
							}]
						}
					}
				}
			});
		});

		it('Should exclude fields from nested arrays when pattern targets deep nested structure', async function() {

			extraProcess = api => {
				api.excludeFieldsLogRequestData = ['shipping.*.items.*.quantity'];
				api.excludeFieldsLogResponseBody = ['orders.*.products.*.price'];
			};

			responseBody = {
				message: 'ok',
				orders: [{
					id: 'order-1',
					products: [{
						id: 'prod-1',
						price: 100.50,
						name: 'Product A'
					}]
				}]
			};

			await test({
				...defaultApi,
				data: {
					orderId: 'order-123',
					shipping: [{
						id: 'ship-1',
						provider: 'fedex',
						items: [{
							id: 'item-1',
							quantity: 5,
							weight: '2kg'
						}]
					}]
				}
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-enabled',
				log: {
					api: {
						endpoint: 'logs-enabled',
						httpMethod: 'get'
					},
					request: {
						data: {
							orderId: 'order-123',
							shipping: [{
								id: 'ship-1',
								provider: 'fedex',
								items: [{
									id: 'item-1',
									weight: '2kg'
								}]
							}]
						}
					},
					response: {
						code: 200,
						body: {
							message: 'ok',
							orders: [{
								id: 'order-1',
								products: [{
									id: 'prod-1',
									name: 'Product A'
								}]
							}]
						}
					}
				}
			});
		});

		it('Should exclude fields when using wildcard for unknown intermediate paths', async function() {

			extraProcess = api => {
				api.excludeFieldsLogRequestData = ['item.**.quantity'];
				api.excludeFieldsLogResponseBody = ['result.**.secretData'];
			};

			responseBody = {
				message: 'ok',
				result: {
					data: {
						nested: {
							secretData: 'hidden-value'
						},
						publicInfo: 'visible'
					}
				}
			};

			await test({
				...defaultApi,
				data: {
					orderId: 'order-123',
					item: {
						details: {
							specs: {
								quantity: 10
							},
							name: 'Product A'
						}
					}
				}
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-enabled',
				log: {
					api: {
						endpoint: 'logs-enabled',
						httpMethod: 'get'
					},
					request: {
						data: {
							orderId: 'order-123',
							item: {
								details: {
									specs: {},
									name: 'Product A'
								}
							}
						}
					},
					response: {
						code: 200,
						body: {
							message: 'ok',
							result: {
								data: {
									nested: {},
									publicInfo: 'visible'
								}
							}
						}
					}
				}
			});
		});

		it('Should exclude fields when one pattern exists and another does not', async function() {

			extraProcess = api => {
				api.excludeFieldsLogRequestData = [
					'shipping.*.secondFactor',
					'shipping.*.deliveryWindows.initialDate'
				];
				api.excludeFieldsLogResponseBody = [
					'password',
					'nonExistentField.*.value'
				];
			};

			responseBody = {
				message: 'ok',
				password: 'secret123',
				otherData: 'visible'
			};

			await test({
				...defaultApi,
				data: {
					orderId: 'order-123',
					shipping: [{
						id: 'ship-1',
						secondFactor: 'auth-token',
						provider: 'fedex'
					}]
				}
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-enabled',
				log: {
					api: {
						endpoint: 'logs-enabled',
						httpMethod: 'get'
					},
					request: {
						data: {
							orderId: 'order-123',
							shipping: [{
								id: 'ship-1',
								provider: 'fedex'
							}]
						}
					},
					response: {
						code: 200,
						body: {
							message: 'ok',
							otherData: 'visible'
						}
					}
				}
			});
		});

		it('Should exclude all fields when wildcard pattern is used', async function() {

			extraProcess = api => {
				api.excludeFieldsLogRequestData = ['*'];
				api.excludeFieldsLogResponseBody = ['*'];
			};

			responseBody = {
				message: 'ok',
				data: { some: 'value' }
			};

			await test({
				...defaultApi,
				data: {
					orderId: 'order-123',
					customer: 'john@example.com'
				}
			}, 200);

			sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
				...commonLog,
				entity: 'logs-enabled',
				log: {
					api: {
						endpoint: 'logs-enabled',
						httpMethod: 'get'
					},
					request: {
						data: {}
					},
					response: {
						code: 200,
						body: {}
					}
				}
			});
		});

		context('When fields from excludeFields arrays should not be excluded from the log', () => {

			it('Should not exclude fields when excludeFields patterns do not match existing fields', async function() {

				extraProcess = api => {
					api.excludeFieldsLogRequestData = [
						'',
						'*.shipping.*.deliveryWindows.initialDate',
						'.secondFactor.value',
						'location.address.'
					];
					api.excludeFieldsLogResponseBody = [
						'*.nonExistent.*.field',
						'invalidPattern'
					];
				};

				responseBody = {
					message: 'ok',
					data: { some: 'value' }
				};

				await test({
					...defaultApi,
					data: {
						orderId: 'order-123',
						shipping: [{
							id: 'ship-1',
							secondFactor: 'auth-token',
							provider: 'fedex'
						}]
					}
				}, 200);

				sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
					...commonLog,
					entity: 'logs-enabled',
					log: {
						api: {
							endpoint: 'logs-enabled',
							httpMethod: 'get'
						},
						request: {
							data: {
								orderId: 'order-123',
								shipping: [{
									id: 'ship-1',
									secondFactor: 'auth-token',
									provider: 'fedex'
								}]
							}
						},
						response: {
							code: 200,
							body: {
								message: 'ok',
								data: { some: 'value' }
							}
						}
					}
				});
			});

			it('Should not exclude fields when excludeFields arrays are empty', async function() {

				extraProcess = api => {
					api.excludeFieldsLogRequestData = [];
					api.excludeFieldsLogResponseBody = [];
				};

				responseBody = {
					message: 'ok',
					password: 'secret123'
				};

				await test({
					...defaultApi,
					data: {
						orderId: 'order-123',
						password: 'user-secret'
					}
				}, 200);

				sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
					...commonLog,
					entity: 'logs-enabled',
					log: {
						api: {
							endpoint: 'logs-enabled',
							httpMethod: 'get'
						},
						request: {
							data: {
								orderId: 'order-123',
								password: 'user-secret'
							}
						},
						response: {
							code: 200,
							body: {
								message: 'ok',
								password: 'secret123'
							}
						}
					}
				});
			});
		});

		it('Should not log the api request with get method when api.shouldCreateLog is not set', async function() {
			await test({
				...defaultApi,
				endpoint: 'api/valid-endpoint'
			}, 200);
			sinon.assert.notCalled(Log.add);
		});

		it('Should not log the api request when api.shouldCreateLog is false', async function() {

			await test({
				...defaultApi,
				endpoint: 'api/logs-disabled'
			}, 200);
			sinon.assert.notCalled(Log.add);
		});

		context('core logs', () => {

			it('Should log the api request as a core log when shouldLogAsCore getter returns true, even having a clientCode', async function() {

				await test({
					...defaultApi,
					endpoint: 'api/logs-as-core'
				}, 200);

				sinon.assert.calledWithMatch(Log.addCore, {
					...commonLog,
					entity: 'logs-as-core',
					log: {
						api: {
							endpoint: 'logs-as-core',
							httpMethod: 'get'
						},
						request: {},
						response: {
							code: 200
						}
					}
				});
				sinon.assert.notCalled(Log.add);
			});

			it('Should log the api request as a core log when the session has no clientCode', async function() {

				await test({
					...defaultApi,
					authenticationData: {},
					endpoint: 'api/logs-minimal'
				}, 200);

				sinon.assert.calledWithMatch(Log.addCore, {
					...commonLog,
					entity: 'logs-minimal',
					log: {
						api: {
							endpoint: 'logs-minimal',
							httpMethod: 'get'
						},
						request: {},
						response: {
							code: 200
						}
					}
				});
				sinon.assert.notCalled(Log.add);
			});

			it('Should log the api request to the client when shouldLogAsCore getter returns false (default) and session has a clientCode', async function() {

				await test({
					...defaultApi,
					endpoint: 'api/logs-minimal'
				}, 200);

				sinon.assert.calledWithMatch(Log.add, 'fizzmod', {
					...commonLog,
					entity: 'logs-minimal'
				});
				sinon.assert.notCalled(Log.addCore);
			});

			it('Should log the api request as a core log when there is no session at all', async function() {

				sinon.stub(Dispatcher.prototype, 'setSession'); // simulates a request that never got a session assigned

				await test({
					...defaultApi,
					endpoint: 'api/logs-minimal'
				}, 200);

				sinon.assert.calledWithMatch(Log.addCore, {
					...commonLog,
					entity: 'logs-minimal',
					log: {
						api: {
							endpoint: 'logs-minimal',
							httpMethod: 'get'
						},
						request: {},
						response: {
							code: 200
						}
					}
				});
				sinon.assert.notCalled(Log.add);
			});

			it('Should not crash the logging step, nor call Log.add/Log.addCore, when prepare() fails before an endpoint is set', async function() {

				await assert.rejects(() => test({
					endpoint: 'api/no-process-method'
				}), {
					body: {
						message: 'API \'NoProcessMethod\' Method \'process\' not found'
					}
				});

				sinon.assert.notCalled(Log.add);
				sinon.assert.notCalled(Log.addCore);
			});
		});
	});
});
